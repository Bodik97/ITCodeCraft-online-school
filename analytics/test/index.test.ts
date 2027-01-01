import { env, exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import schema from "../migrations/0001_events.sql?raw";
import reviewsSchema from "../migrations/0002_reviews.sql?raw";
import logsSchema from "../migrations/0003_logs.sql?raw";
import { aggregateLeads, stage, toIsoDate } from "../src/data.ts";
import { demoSummary } from "../src/demo.ts";
import { siteSummary } from "../src/site.ts";
import { compareWeeks, weekPeriods, writeDigest } from "../src/weekly.ts";

const migrate = (sql: string) =>
	env.DB.batch(
		sql
			.replaceAll(/--.*$/gm, "")
			.split(";")
			.filter((s) => s.trim())
			.map((s) => env.DB.prepare(s)),
	);

it("закриває API без Cloudflare Access на не-локальній адресі", async () => {
	const res = await exports.default.fetch("https://analytics.example.com/api/summary");
	expect(res.status).toBe(503);
	expect(await res.json()).toEqual({ error: "access_not_configured" });
});

it("локально без ключів віддає демо-дані без персональних полів", async () => {
	const res = await exports.default.fetch(
		"http://localhost/api/summary?from=2026-12-01&to=2026-12-07",
	);
	expect(res.status).toBe(200);
	const body = await res.json<{ demo: boolean; leads: { total: { leads: number } } }>();
	expect(body.demo).toBe(true);
	expect(body.leads.total.leads).toBeGreaterThan(0);
	expect(JSON.stringify(body)).not.toMatch(/"(name|phone|email)":/i);
});

it("розбирає дати з таблиці", () => {
	expect(toIsoDate("25.12.2026 10:15:00")).toBe("2026-12-25");
	expect(toIsoDate("2026-12-25T08:00:00.000Z")).toBe("2026-12-25");
	expect(toIsoDate("5/1/2026")).toBe("2026-01-05");
	expect(toIsoDate("")).toBe("");
});

it("визначає етап воронки за статусом", () => {
	expect(stage("")).toBe(0);
	expect(stage("Додзвонилися")).toBe(1);
	expect(stage("Пробний урок")).toBe(2);
	expect(stage("Оплата")).toBe(3);
});

it("агрегує заявки й не повертає імена чи телефони", () => {
	const rows: Array<Record<string, string>> = [
		{
			Дата: "02.12.2026",
			name: "Тест",
			phone: "+380",
			Course: "Roblox",
			Source: "google",
			Medium: "cpc",
			Статус: "Оплата",
			Сума: "5600",
		},
		{
			Дата: "03.12.2026",
			name: "Тест2",
			phone: "+381",
			Course: "Scratch",
			Source: "",
			Medium: "",
			Статус: "",
		},
		{ Дата: "20.11.2026", name: "Поза періодом", Course: "Roblox" },
	];
	const spend = [{ Дата: "02.12.2026", Source: "google", Medium: "cpc", Сума: "1000" }];
	const s = aggregateLeads(rows, spend, "2026-12-01", "2026-12-31");
	expect(s.total).toMatchObject({ leads: 2, paid: 1, revenue: 5600, spend: 1000 });
	expect(s.bySource.find((b) => b.key === "google / cpc")).toMatchObject({ leads: 1, spend: 1000 });
	expect(JSON.stringify(s)).not.toContain("Тест");
});

it("заглушки «-» вважаються незаданими й API лишається закритим", async () => {
	const res = await exports.default.fetch("https://analytics.example.com/api/me");
	expect(res.status).toBe(503);
});

const add = (sid: string, name: string, path = "/", section = "", label = "", day = "2026-12-10") =>
	env.DB.prepare(
		`INSERT INTO events (ts, day, sid, name, path, section, label, source, medium, device)
		 VALUES (0, ?, ?, ?, ?, ?, ?, ?, ?, 'mobile')`,
	).bind(
		day,
		sid,
		name,
		path,
		section,
		label,
		sid === "a" ? "google" : "(direct)",
		sid === "a" ? "cpc" : "(none)",
	);

it("рахує візити, шлях до заявки та секції з власних подій", async () => {
	await migrate(schema);
	await env.DB.batch([
		add("a", "pageview"),
		add("a", "pageview", "/roblox/"),
		add("a", "section_view", "/", "faq"),
		add("a", "form_view", "/roblox/"),
		add("a", "form_start", "/roblox/"),
		add("a", "form_invalid", "/roblox/", "", "phone"),
		add("a", "form_invalid", "/roblox/", "", "phone"),
		add("a", "lead", "/roblox/", "", "Roblox"),
		add("b", "pageview"),
		add("c", "pageview", "/", "", "", "2026-11-01"),
	]);
	const s = await siteSummary(env.DB, "2026-12-01", "2026-12-31");
	expect(s.since).toBe("2026-11-01");
	expect(s.total).toMatchObject({ visits: 2, views: 3, formViews: 1, formStarts: 1, leads: 1 });
	expect(s.daily).toEqual([{ date: "2026-12-10", visits: 2, leads: 1 }]);
	expect(s.sources).toContainEqual({ key: "google / cpc", visits: 1, leads: 1 });
	expect(s.sources).toContainEqual({ key: "Прямий захід", visits: 1, leads: 0 });
	expect(s.pages).toEqual([
		{ key: "/", visits: 2, formViews: 0, formStarts: 0, leads: 0 },
		{ key: "/roblox/", visits: 1, formViews: 1, formStarts: 1, leads: 1 },
	]);
	const roblox = await siteSummary(env.DB, "2026-12-01", "2026-12-31", "/roblox/");
	expect(roblox.total).toMatchObject({ visits: 1, views: 1, formStarts: 1, leads: 1 });
	expect(roblox.sections).toEqual([]);
	expect(roblox.pages).toEqual(s.pages);
	const home = await siteSummary(env.DB, "2026-12-01", "2026-12-31", "/");
	expect(home.total).toMatchObject({ visits: 2, leads: 0, formStarts: 0 });
	expect(home.sections).toHaveLength(1);
	expect(s.courses).toEqual([{ key: "Roblox", n: 1 }]);
	expect(s.formErrors).toEqual([{ key: "phone", n: 1 }]);
	expect(s.sections).toEqual([{ path: "/", key: "faq", visits: 1, share: 0.5 }]);

	// API віддає ці дані й без ключів Google
	const res = await exports.default.fetch(
		"http://localhost/api/summary?from=2026-12-01&to=2026-12-31",
	);
	const body = await res.json<{
		demo: boolean;
		leads: null;
		site: { total: { visits: number } };
	}>();
	expect(body).toMatchObject({ demo: false, leads: null, site: { total: { visits: 2 } } });
});

it("без входу відгуки не прочитати й не змінити", async () => {
	const url = "https://analytics.example.com/api/reviews";
	expect((await exports.default.fetch(url)).status).toBe(503);
	const res = await exports.default.fetch(`${url}/1`, {
		method: "POST",
		headers: { Origin: "https://analytics.example.com" },
		body: JSON.stringify({ status: "published", pages: ["home"] }),
	});
	expect(res.status).toBe(503);
});

const list = async (status: string) =>
	(await exports.default.fetch(`http://localhost/api/reviews?status=${status}`)).json<{
		items: Array<{ pages: Array<string>; reviewed_by: string }>;
		counts: Record<string, number>;
	}>();
const change = async (body: unknown, method = "POST", origin = "http://localhost", id = 1) =>
	(
		await exports.default.fetch(`http://localhost/api/reviews/${id}`, {
			method,
			headers: { Origin: origin },
			body: method === "POST" ? JSON.stringify(body) : undefined,
		})
	).status;

it("менеджер публікує, знімає та видаляє відгук", async () => {
	await migrate(reviewsSchema + logsSchema);
	await env.DB.prepare(
		`INSERT INTO reviews (id, created_at, name, phone, course, rating, text)
		 VALUES (1, 1, 'Тест', '+380670000000', 'Roblox', 5, 'Тестовий текст')`,
	).run();
	const publish = { status: "published", pages: ["home", "roblox"] };

	expect((await list("new")).counts).toEqual({ new: 1, published: 0, rejected: 0 });
	// Чужий сайт, публікація в нікуди, невідома сторінка чи статус
	expect(await change(publish, "POST", "https://evil.example")).toBe(403);
	expect(await change(null, "DELETE", "https://evil.example")).toBe(403);
	expect(await change({ status: "published", pages: [] })).toBe(400);
	expect(await change({ status: "published", pages: ["home", "x"] })).toBe(400);
	expect(await change({ status: "ok" })).toBe(400);
	expect(await change(publish, "POST", "http://localhost", 99)).toBe(404);
	expect((await list("new")).counts.new).toBe(1);

	expect(await change(publish)).toBe(200);
	expect((await list("published")).items).toMatchObject([
		{ pages: ["home", "roblox"], reviewed_by: "local-dev" },
	]);
	expect(await change({ status: "rejected" })).toBe(200);
	expect((await list("rejected")).items[0].pages).toEqual([]);
	expect(await change(null, "DELETE")).toBe(200);
	expect((await list("rejected")).counts.rejected).toBe(0);
	expect(await change(null, "DELETE")).toBe(404);

	// Журнал: хто видалив, але без даних автора
	const journal = await (await exports.default.fetch("http://localhost/api/logs")).text();
	expect(JSON.parse(journal)).toMatchObject({
		deletions: [{ review_id: 1, deleted_by: "local-dev", course: "Roblox", status: "rejected" }],
	});
	expect(journal).not.toMatch(/Тест|38067/);
});

const mark = async (body: unknown, origin = "http://localhost", host = "http://localhost") =>
	(
		await exports.default.fetch(`${host}/api/forms/1`, {
			method: "POST",
			headers: { Origin: origin },
			body: JSON.stringify(body),
		})
	).status;
const counts = async () => (await exports.default.fetch("http://localhost/api/counts")).json();

it("менеджер позначає збій форми опрацьованим", async () => {
	await migrate(reviewsSchema + logsSchema);
	await env.DB.prepare(
		`INSERT INTO failed_forms (id, created_at, form, path, name, phone)
		 VALUES (1, 1, 'lead', '/', 'Тест', '+380670000000')`,
	).run();

	expect((await exports.default.fetch("https://analytics.example.com/api/logs")).status).toBe(503);
	expect(await mark({ done: true }, "https://evil.example")).toBe(403);
	expect(await mark({ done: "yes" })).toBe(400);
	expect(await counts()).toMatchObject({ forms: 1 });
	expect(await mark({ done: true })).toBe(200);
	expect(await counts()).toMatchObject({ forms: 0 });
	expect(await mark({ done: false })).toBe(200);
	expect(await counts()).toMatchObject({ forms: 1 });
});

it("тиждень — 7 повних днів до вчора проти 7 попередніх", () => {
	expect(weekPeriods(new Date("2027-01-15T10:00:00Z"))).toEqual({
		current: { from: "2027-01-08", to: "2027-01-14" },
		previous: { from: "2027-01-01", to: "2027-01-07" },
	});
});

const weeks = () => {
	const now = demoSummary("2027-01-08", "2027-01-14");
	const before = demoSummary("2027-01-01", "2027-01-07", 11);
	now.site.total.visits = 150;
	before.site.total.visits = 100;
	before.site.total.failed = 0;
	before.site.sources.push({ key: "tiktok / social", visits: 5, leads: 1 });
	return {
		current_week: { from: "2027-01-08", to: "2027-01-14" },
		previous_week: { from: "2027-01-01", to: "2027-01-07" },
		previous_week_complete: true,
		...compareWeeks(now, before),
	};
};

it("порівнює тижні, не губить зниклі джерела й не ділить на нуль", () => {
	const { site } = weeks();
	expect(site.total.visits).toEqual({ now: 150, before: 100, change_pct: 50 });
	expect(site.total.failed).toEqual({ now: 2, before: 0, change_pct: null });
	expect(site.sources.find((s) => s.key === "tiktok / social")).toMatchObject({
		visits: { now: 0, before: 5, change_pct: -100 },
	});
});

const callWeekly = async (host: string, method: string, origin: string) =>
	(await exports.default.fetch(`${host}/api/weekly`, { method, headers: { Origin: origin } }))
		.status;

it("підсумок тижня закритий без входу, для чужих сайтів і для GET", async () => {
	expect(
		await callWeekly("https://analytics.example.com", "POST", "https://analytics.example.com"),
	).toBe(503);
	expect(await callWeekly("http://localhost", "POST", "https://evil.example")).toBe(403);
	expect(await callWeekly("http://localhost", "GET", "http://localhost")).toBe(405);
});

/** Відповідь Claude без мережі: справжніх (платних) запитів тести не роблять. */
const reply = (stop: string, text: string) => async () =>
	Response.json({
		id: "msg_1",
		type: "message",
		role: "assistant",
		model: "claude-opus-5-6",
		content: [{ type: "text", text }],
		stop_reason: stop,
		usage: { input_tokens: 1, output_tokens: 1 },
	});

const denied = async () => Response.json({ error: { message: "bad key" } }, { status: 401 });

it("повертає підсумок Claude, а збої — зрозумілим кодом", async () => {
	const digest = {
		headline: "Візитів побільшало",
		changes: [{ tone: "good", text: "100 → 150" }],
		checks: [{ action: "Перевірити форму", reason: "2 збої" }],
	};
	let sent = "";
	const ok = await writeDigest("test", weeks(), async (_url, init) => {
		sent = String(init?.body);
		return reply("end_turn", JSON.stringify(digest))();
	});
	expect(ok).toEqual({ digest });
	expect(sent).not.toMatch(/phone\\?":\s*\\?"|\+380/);

	const failed = { error: "ai_failed" };
	expect(await writeDigest("test", weeks(), reply("refusal", ""))).toEqual(failed);
	expect(await writeDigest("test", weeks(), reply("max_tokens", '{"headline":'))).toEqual(failed);
	expect(await writeDigest("test", weeks(), denied)).toEqual({ error: "ai_key" });
});
