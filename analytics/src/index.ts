import { env } from "cloudflare:workers";
import { verifyAccess } from "./access.ts";
import { aggregateLeads } from "./data.ts";
import type { Row } from "./data.ts";
import { demoSummary } from "./demo.ts";
import { ga4Report, parseServiceAccount, sheetRows } from "./google.ts";
import { listLogs, markForm, pendingCounts } from "./logs.ts";
import { decideReview, deleteReview, listReviews, parseDecision } from "./reviews.ts";
import { siteSummary } from "./site.ts";
import { compareWeeks, weekPeriods, writeDigest } from "./weekly.ts";
import type { Week } from "./weekly.ts";

const SECURITY_HEADERS = {
	"Cache-Control": "private, no-store",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"X-Robots-Tag": "noindex, nofollow",
};

const json = (data: unknown, status = 200): Response =>
	new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS },
	});

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function range(url: URL): { from: string; to: string } {
	const today = new Date();
	const toParam = url.searchParams.get("to") ?? "";
	const to = ISO.test(toParam) ? toParam : isoDay(today);
	const fromDefault = isoDay(new Date(today.getTime() - 29 * 86_400_000));
	const fromParam = url.searchParams.get("from") ?? "";
	const from = ISO.test(fromParam) ? fromParam : fromDefault;
	return from <= to ? { from, to } : { from: to, to: from };
}

/** Обрана сторінка (`?page=/roblox/`) або порожньо — увесь сайт. */
function pageParam(url: URL): string {
	const page = url.searchParams.get("page") ?? "";
	return /^\/[\w/.-]{0,199}$/.test(page) ? page : "";
}

const n = (s: string | undefined) => Number(s ?? 0) || 0;

/** Секрет заданий? «-» — заглушка першого деплою, коли значень ще немає. */
const isSet = (v: string | undefined): v is string => Boolean(v && v.trim() !== "-");

const isLocal = (url: URL) => url.hostname === "localhost" || url.hostname === "127.0.0.1";

/** Які налаштування ще не задані (лише назви, без значень). */
function missingSettings(): Array<string> {
	const all = {
		ACCESS_TEAM_DOMAIN: env.ACCESS_TEAM_DOMAIN,
		ACCESS_AUD: env.ACCESS_AUD,
		GOOGLE_SA_KEY: env.GOOGLE_SA_KEY,
		GA4_PROPERTY_ID: env.GA4_PROPERTY_ID,
		SHEET_ID: env.SHEET_ID,
	};
	return Object.entries(all)
		.filter(([, v]) => !isSet(v))
		.map(([k]) => k);
}

async function authorize(request: Request, url: URL): Promise<{ email: string } | Response> {
	if (isSet(env.ACCESS_TEAM_DOMAIN) && isSet(env.ACCESS_AUD)) {
		const who = await verifyAccess(request, env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD);
		return who ?? json({ error: "unauthorized" }, 401);
	}
	// Без налаштованого Access пускаємо лише локальну розробку; у продакшні — закрито.
	if (isLocal(url)) {
		return { email: "local-dev" };
	}
	return json({ error: "access_not_configured" }, 503);
}

async function summary(url: URL, email: string): Promise<Response> {
	const { from, to } = range(url);
	const errors: Array<string> = [];
	const safe = async <T>(label: string, p: Promise<T>, fallback: T): Promise<T> => {
		try {
			return await p;
		} catch (error) {
			console.error(label, error instanceof Error ? error.message : error);
			errors.push(label);
			return fallback;
		}
	};

	// Власні події сайту — основа дашборда; Google — додаткове джерело
	const sitePromise = safe("site", siteSummary(env.DB, from, to, pageParam(url)), null);
	const missing = missingSettings().filter((k) => !k.startsWith("ACCESS_"));
	if (missing.length) {
		const site = await sitePromise;
		if (isLocal(url) && !site?.since) {
			return json({ ...demoSummary(from, to), user: email, demo: true, missing });
		}
		const base = { from, to, user: email, demo: false, errors, missing };
		return json({ ...base, site, traffic: null, leads: null });
	}

	const sa = parseServiceAccount(env.GOOGLE_SA_KEY);
	const dateRanges = [{ startDate: from, endDate: to }];
	const report = (dimensions: Array<string>, metrics: Array<string>) =>
		ga4Report(sa, env.GA4_PROPERTY_ID, { dateRanges, dimensions, metrics });

	const [site, daily, channels, pages, devices, leadRows, spendRows] = await Promise.all([
		sitePromise,
		safe("ga4", report(["date"], ["sessions", "activeUsers", "keyEvents"]), []),
		safe("ga4", report(["sessionSource", "sessionMedium"], ["sessions", "keyEvents"]), []),
		safe("ga4", report(["landingPage"], ["sessions", "engagementRate", "keyEvents"]), []),
		safe("ga4", report(["deviceCategory"], ["sessions", "keyEvents"]), []),
		safe<Array<Row>>("sheet_leads", sheetRows(sa, env.SHEET_ID, env.LEADS_SHEET), []),
		safe<Array<Row>>("sheet_spend", sheetRows(sa, env.SHEET_ID, env.SPEND_SHEET), []),
	]);

	return json({
		from,
		to,
		user: email,
		demo: false,
		errors: [...new Set(errors)],
		missing: [],
		site,
		traffic: {
			daily: daily
				.map((r) => ({
					date: `${r.date.slice(0, 4)}-${r.date.slice(4, 6)}-${r.date.slice(6, 8)}`,
					sessions: n(r.sessions),
					users: n(r.activeUsers),
					keyEvents: n(r.keyEvents),
				}))
				.sort((a, b) => a.date.localeCompare(b.date)),
			channels: channels
				.map((r) => ({
					key: `${r.sessionSource} / ${r.sessionMedium}`,
					sessions: n(r.sessions),
					keyEvents: n(r.keyEvents),
				}))
				.sort((a, b) => b.sessions - a.sessions)
				.slice(0, 15),
			pages: pages
				.map((r) => ({
					key: r.landingPage.split("?")[0] || "/",
					sessions: n(r.sessions),
					engagement: n(r.engagementRate),
					keyEvents: n(r.keyEvents),
				}))
				.sort((a, b) => b.sessions - a.sessions)
				.slice(0, 15),
			devices: devices.map((r) => ({
				key: r.deviceCategory,
				sessions: n(r.sessions),
				keyEvents: n(r.keyEvents),
			})),
		},
		leads: aggregateLeads(leadRows, spendRows, from, to),
	});
}

/** Вхід тримається на cookie, тому зміни приймаємо лише зі сторінки самої адмінки (захист від CSRF). */
const isOwnPage = (request: Request, url: URL) => request.headers.get("Origin") === url.origin;

/** /api/logs — розділ «Помилки»; /api/forms/<id> — позначка «Опрацьовано». */
async function logs(request: Request, url: URL, email: string): Promise<Response> {
	if (url.pathname === "/api/logs") {
		return request.method === "GET"
			? json(await listLogs(env.DB))
			: json({ error: "method_not_allowed" }, 405);
	}
	const id = Number(/^\/api\/forms\/(\d{1,15})$/.exec(url.pathname)?.[1]);
	if (!id) {
		return json({ error: "not_found" }, 404);
	}
	if (request.method !== "POST") {
		return json({ error: "method_not_allowed" }, 405);
	}
	if (!isOwnPage(request, url)) {
		return json({ error: "forbidden" }, 403);
	}
	const body = await request.json<{ done?: unknown } | null>().catch(() => null);
	if (typeof body?.done !== "boolean") {
		return json({ error: "invalid" }, 400);
	}
	return (await markForm(env.DB, id, body.done, email))
		? json({ ok: true })
		: json({ error: "not_found" }, 404);
}

/** /api/reviews — список; /api/reviews/<id> — рішення (POST) або остаточне видалення (DELETE). */
async function reviews(request: Request, url: URL, email: string): Promise<Response> {
	if (url.pathname === "/api/reviews") {
		return request.method === "GET"
			? json(await listReviews(env.DB, url.searchParams.get("status")))
			: json({ error: "method_not_allowed" }, 405);
	}
	const id = Number(/^\/api\/reviews\/(\d{1,15})$/.exec(url.pathname)?.[1]);
	if (!id) {
		return json({ error: "not_found" }, 404);
	}
	if (request.method !== "POST" && request.method !== "DELETE") {
		return json({ error: "method_not_allowed" }, 405);
	}
	if (!isOwnPage(request, url)) {
		return json({ error: "forbidden" }, 403);
	}
	let found: boolean;
	if (request.method === "DELETE") {
		found = await deleteReview(env.DB, id, email);
	} else {
		const decision = parseDecision(await request.json().catch(() => null));
		if (!decision) {
			return json({ error: "invalid" }, 400);
		}
		found = await decideReview(env.DB, id, decision, email);
	}
	return found ? json({ ok: true }) : json({ error: "not_found" }, 404);
}

/** Заявки з Google Таблиці за обидва тижні; без доступу до неї підсумок будується лише з подій сайту. */
async function weeklyLeads(periods: ReturnType<typeof weekPeriods>) {
	if (!isSet(env.GOOGLE_SA_KEY) || !isSet(env.SHEET_ID)) {
		return null;
	}
	try {
		const sa = parseServiceAccount(env.GOOGLE_SA_KEY);
		const [rows, spend] = await Promise.all([
			sheetRows(sa, env.SHEET_ID, env.LEADS_SHEET),
			// Аркуша витрат може не бути
			sheetRows(sa, env.SHEET_ID, env.SPEND_SHEET).catch((): Array<Row> => []),
		]);
		const of = ({ from, to }: { from: string; to: string }) =>
			aggregateLeads(rows, spend, from, to);
		return { current: of(periods.current), previous: of(periods.previous) };
	} catch (error) {
		console.error("weekly_leads", error instanceof Error ? error.message : error);
		return null;
	}
}

/** POST /api/weekly — підсумок тижня від Claude. Запит платний, тому лише за натисканням кнопки. */
async function weekly(request: Request, url: URL): Promise<Response> {
	if (url.pathname !== "/api/weekly") {
		return json({ error: "not_found" }, 404);
	}
	if (request.method !== "POST") {
		return json({ error: "method_not_allowed" }, 405);
	}
	if (!isOwnPage(request, url)) {
		return json({ error: "forbidden" }, 403);
	}
	if (!isSet(env.ANTHROPIC_API_KEY)) {
		return json({ error: "ai_not_configured" }, 503);
	}
	const periods = weekPeriods(new Date());
	const { current, previous } = periods;
	const [siteNow, siteBefore, leads] = await Promise.all([
		siteSummary(env.DB, current.from, current.to),
		siteSummary(env.DB, previous.from, previous.to),
		weeklyLeads(periods),
	]);
	let now: Week = { site: siteNow, leads: leads?.current ?? null };
	let before: Week = { site: siteBefore, leads: leads?.previous ?? null };
	let complete = siteNow.since !== null && siteNow.since <= previous.from;
	const demo = isLocal(url) && !siteNow.since;
	if (demo) {
		now = demoSummary(current.from, current.to);
		before = demoSummary(previous.from, previous.to, 11);
		complete = true;
	}
	if (!now.site.total.visits && !now.leads?.total.leads) {
		return json({ error: "no_data" }, 409);
	}
	const result = await writeDigest(env.ANTHROPIC_API_KEY, {
		current_week: current,
		previous_week: previous,
		previous_week_complete: complete,
		...compareWeeks(now, before),
	});
	return "error" in result
		? json(result, 502)
		: json({ ...result.digest, ...current, demo, complete });
}

const SECTIONS = new Map([
	["reviews", reviews],
	["logs", logs],
	["forms", logs],
	["weekly", weekly],
]);

export default {
	async fetch(request): Promise<Response> {
		const url = new URL(request.url);
		if (!url.pathname.startsWith("/api/")) {
			return new Response("Not found", { status: 404 });
		}
		const auth = await authorize(request, url);
		if ("status" in auth) {
			return auth;
		}

		const section = SECTIONS.get(url.pathname.split("/")[2]);
		if (section) {
			try {
				return await section(request, url, auth.email);
			} catch (error) {
				console.error(url.pathname, error instanceof Error ? error.message : error);
				return json({ error: "internal" }, 500);
			}
		}
		if (request.method !== "GET") {
			return json({ error: "method_not_allowed" }, 405);
		}

		if (url.pathname === "/api/counts") {
			return json(await pendingCounts(env.DB));
		}
		if (url.pathname === "/api/me") {
			return json({ user: auth.email, missing: missingSettings() });
		}
		if (url.pathname === "/api/summary") {
			try {
				return await summary(url, auth.email);
			} catch (error) {
				console.error("summary", error instanceof Error ? error.message : error);
				return json({ error: "internal" }, 500);
			}
		}
		return json({ error: "not_found" }, 404);
	},
} satisfies ExportedHandler;
