import { env, exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import schema from "../migrations/0001_events.sql?raw";
import { aggregateLeads, stage, toIsoDate } from "../src/data.ts";
import { siteSummary } from "../src/site.ts";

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
	await env.DB.batch(
		schema
			.replaceAll(/--.*$/gm, "")
			.split(";")
			.filter((s) => s.trim())
			.map((s) => env.DB.prepare(s)),
	);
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
