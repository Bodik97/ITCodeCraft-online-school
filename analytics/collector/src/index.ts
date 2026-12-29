import { env } from "cloudflare:workers";
import { saveFailedForm, saveJsError } from "./logs.ts";
import { cleanReview, publishedReviews, saveReview } from "./reviews.ts";
import { cleanBatch, kyivDay } from "./validate.ts";

const MAX_BODY = 16_384;
const KEEP_DAYS = 396;
/** Відхилені відгуки містять телефон, тому довго їх не тримаємо. */
const KEEP_REJECTED_DAYS = 90;
const KEEP_LOG_DAYS = 90;
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit/i;

function allowedOrigin(request: Request): string | null {
	const origin = request.headers.get("Origin") ?? "";
	if (env.ALLOWED_ORIGINS.split(",").includes(origin)) {
		return origin;
	}
	// Локальна розробка: лише коли й сам Worker запущено локально
	const self = new URL(request.url).hostname;
	const isLocal = self === "localhost" || self === "127.0.0.1";
	return isLocal && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin) ? origin : null;
}

const reply = (status: number, origin?: string): Response =>
	new Response(null, {
		status,
		headers: {
			"Cache-Control": "no-store",
			...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : null),
		},
	});

const json = (data: unknown, status: number, origin: string, cache = "no-store"): Response =>
	new Response(JSON.stringify(data), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": cache,
			"Access-Control-Allow-Origin": origin,
			Vary: "Origin",
		},
	});

async function reviews(request: Request, url: URL): Promise<Response> {
	const origin = allowedOrigin(request);
	if (!origin) {
		return reply(403);
	}
	try {
		if (request.method === "GET") {
			const items = await publishedReviews(env.DB, url.searchParams.get("page") ?? "");
			return json({ items }, 200, origin, "public, max-age=300");
		}
		if (request.method !== "POST") {
			return reply(405, origin);
		}
		const { success } = await env.REVIEWS_LIMITER.limit({
			key: request.headers.get("CF-Connecting-IP") ?? "local",
		});
		if (!success) {
			return json({ ok: false, error: "too_many" }, 429, origin);
		}
		if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) {
			return json({ ok: false, error: "too_large" }, 413, origin);
		}
		const review = cleanReview(await request.text());
		if (!review) {
			return json({ ok: false, error: "invalid" }, 400, origin);
		}
		if (review !== "spam") {
			await saveReview(env.DB, review);
		}
		return json({ ok: true }, 200, origin);
	} catch (error) {
		console.error("reviews", error instanceof Error ? error.message : error);
		return json({ ok: false, error: "internal" }, 500, origin);
	}
}

/** POST /failed-form і /error. */
async function logs(request: Request, isForm: boolean): Promise<Response> {
	const origin = allowedOrigin(request);
	if (!origin) {
		return reply(403);
	}
	if (request.method !== "POST") {
		return reply(405, origin);
	}
	const ua = request.headers.get("User-Agent") ?? "bot";
	if (BOTS.test(ua)) {
		return reply(204, origin);
	}
	const { success } = await (isForm ? env.FORMS_LIMITER : env.LIMITER).limit({
		key: request.headers.get("CF-Connecting-IP") ?? "local",
	});
	if (!success) {
		return reply(429, origin);
	}
	const body = await request.text();
	if (body.length > MAX_BODY) {
		return reply(413, origin);
	}
	try {
		const saved = await (isForm ? saveFailedForm(env.DB, body) : saveJsError(env.DB, body, ua));
		return reply(saved ? 204 : 400, origin);
	} catch (error) {
		console.error("logs", error instanceof Error ? error.message : error);
		return reply(500, origin);
	}
}

export default {
	async fetch(request): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/reviews") {
			return reviews(request, url);
		}
		if (url.pathname === "/failed-form" || url.pathname === "/error") {
			return logs(request, url.pathname === "/failed-form");
		}
		if (url.pathname !== "/e") {
			return reply(404);
		}
		if (request.method !== "POST") {
			return reply(405);
		}
		const origin = allowedOrigin(request);
		if (!origin) {
			return reply(403);
		}
		if (BOTS.test(request.headers.get("User-Agent") ?? "bot")) {
			return reply(204, origin);
		}
		// IP потрібен лише як ключ лічильника запитів; у базу він не записується
		const { success } = await env.LIMITER.limit({
			key: request.headers.get("CF-Connecting-IP") ?? "local",
		});
		if (!success) {
			return reply(429, origin);
		}
		if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) {
			return reply(413, origin);
		}
		const text = await request.text();
		if (text.length > MAX_BODY) {
			return reply(413, origin);
		}

		const batch = cleanBatch(text);
		if (!batch) {
			return reply(400, origin);
		}

		const ts = Date.now();
		const day = kyivDay(ts);
		const insert = env.DB.prepare(
			`INSERT INTO events (ts, day, sid, name, path, section, label, source, medium, campaign, landing, device)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		);
		try {
			await env.DB.batch(
				batch.events.map((e) =>
					insert.bind(
						ts,
						day,
						batch.sid,
						e.name,
						e.path,
						e.section,
						e.label,
						batch.source,
						batch.medium,
						batch.campaign,
						batch.landing,
						batch.device,
					),
				),
			);
		} catch (error) {
			console.error("insert", error instanceof Error ? error.message : error);
			return reply(500, origin);
		}
		return reply(204, origin);
	},

	async scheduled(controller): Promise<void> {
		const oldest = kyivDay(controller.scheduledTime - KEEP_DAYS * 86_400_000);
		const rejectedBefore = controller.scheduledTime - KEEP_REJECTED_DAYS * 86_400_000;
		const logsBefore = controller.scheduledTime - KEEP_LOG_DAYS * 86_400_000;
		await env.DB.batch([
			env.DB.prepare("DELETE FROM failed_forms WHERE created_at < ?").bind(logsBefore),
			env.DB.prepare("DELETE FROM js_errors WHERE last_at < ?").bind(logsBefore),
			env.DB.prepare("DELETE FROM events WHERE day < ?").bind(oldest),
			env.DB.prepare("DELETE FROM reviews WHERE status = 'rejected' AND reviewed_at < ?").bind(
				rejectedBefore,
			),
		]);
	},
} satisfies ExportedHandler;
