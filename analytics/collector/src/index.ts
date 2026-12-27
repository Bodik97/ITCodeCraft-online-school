import { env } from "cloudflare:workers";
import { cleanBatch, kyivDay } from "./validate.ts";

const MAX_BODY = 16_384;
const KEEP_DAYS = 396;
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

export default {
	async fetch(request): Promise<Response> {
		if (new URL(request.url).pathname !== "/e") {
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
		await env.DB.prepare("DELETE FROM events WHERE day < ?").bind(oldest).run();
	},
} satisfies ExportedHandler;
