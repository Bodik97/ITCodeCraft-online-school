import { createScheduledController } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import events from "../../migrations/0001_events.sql?raw";
import reviews from "../../migrations/0002_reviews.sql?raw";
import logs from "../../migrations/0003_logs.sql?raw";
import { browserName } from "../src/logs.ts";
import worker from "../src/index.ts";
import { cleanBatch, kyivDay, text } from "../src/validate.ts";

const SID = "11111111-2222-3333-4444-555555555555";
const UA = "Mozilla/5.0 (iPhone) Safari";
const batch = (events: Array<unknown>, extra = {}) =>
	JSON.stringify({ sid: SID, source: "google", medium: "cpc", device: "mobile", events, ...extra });

function send(body: string, headers: Record<string, string> = {}, method = "POST") {
	return exports.default.fetch("https://events.example.com/e", {
		method,
		headers: { Origin: "https://itcodecraft.tech", "User-Agent": UA, ...headers },
		body: method === "POST" ? body : undefined,
	});
}
const rows = async () => (await env.DB.prepare("SELECT * FROM events").all()).results;

beforeEach(async () => {
	const sql = (events + reviews + logs).replaceAll(/--.*$/gm, "");
	await env.DB.batch(
		sql
			.split(";")
			.filter((s) => s.trim())
			.map((s) => env.DB.prepare(s)),
	);
	await env.DB.prepare("DELETE FROM events").run();
	await env.DB.batch(
		["reviews", "failed_forms", "js_errors"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
	);
});

it("записує події й відповідає сайту дозволом CORS", async () => {
	const res = await send(
		batch([
			{ name: "pageview", path: "/roblox/?phone=1" },
			{ name: "lead", path: "/roblox/", label: "Roblox" },
		]),
	);
	expect(res.status).toBe(204);
	expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://itcodecraft.tech");
	const saved = await rows();
	expect(saved).toHaveLength(2);
	expect(saved[0]).toMatchObject({ name: "pageview", path: "/roblox/", source: "google" });
});

it("відхиляє чужі сайти, інші методи й зіпсовані запити", async () => {
	const ok = batch([{ name: "pageview", path: "/" }]);
	expect((await send(ok, { Origin: "https://evil.example" })).status).toBe(403);
	expect((await send(ok, { Origin: "http://localhost:4321" })).status).toBe(403);
	expect((await send(ok, {}, "GET")).status).toBe(405);
	expect((await send("{")).status).toBe(400);
	expect((await send("x".repeat(20_000))).status).toBe(413);
	expect(await rows()).toHaveLength(0);
});

it("не рахує ботів", async () => {
	const res = await send(batch([{ name: "pageview", path: "/" }]), {
		"User-Agent": "Googlebot/2.1",
	});
	expect(res.status).toBe(204);
	expect(await rows()).toHaveLength(0);
});

it("відкидає невідомі події та прибирає контакти", () => {
	const b = cleanBatch(
		batch([
			{ name: "hack", path: "/" },
			{ name: "cta_click", path: "/", label: "+38 (067) 123-45-67" },
		]),
	);
	expect(b?.events).toEqual([{ name: "cta_click", path: "/", section: "", label: "[контакт]" }]);
	expect(text("пишіть a.b@mail.com", 80)).toBe("пишіть [контакт]");
	expect(cleanBatch(batch([{ name: "pageview", path: "/" }], { sid: "1" }))).toBeNull();
});

it("рахує день за Києвом", () => {
	expect(kyivDay(Date.UTC(2026, 11, 27, 22, 30))).toBe("2026-12-28");
	expect(kyivDay(Date.UTC(2026, 6, 1, 21, 30))).toBe("2026-07-02");
});

it("видаляє лише події, старші за 13 місяців", async () => {
	await send(batch([{ name: "pageview", path: "/" }]));
	await env.DB.prepare(
		"INSERT INTO events (ts, day, sid, name, path) VALUES (0, '2020-01-01', 'old', 'pageview', '/')",
	).run();
	await worker.scheduled(createScheduledController({ scheduledTime: new Date() }));
	const left = await rows();
	expect(left).toHaveLength(1);
	expect(left[0].sid).toBe(SID);
});

const REVIEW = {
	name: "Тест",
	role: "тестовий підпис",
	phone: "+38 (067) 000-00-00",
	course: "Roblox",
	rating: 5,
	text: "Тестовий текст відгуку, довший за двадцять символів.",
	consent: true,
	website: "",
};
let ip = 0;
const sendReview = (data: unknown, headers: Record<string, string> = {}) =>
	exports.default.fetch("https://events.example.com/reviews", {
		method: "POST",
		headers: {
			Origin: "https://itcodecraft.tech",
			"CF-Connecting-IP": `10.0.0.${++ip}`,
			...headers,
		},
		body: JSON.stringify(data),
	});
const listReviews = (page: string) =>
	exports.default.fetch(`https://events.example.com/reviews?page=${page}`, {
		headers: { Origin: "https://itcodecraft.tech" },
	});
const savedReviews = async () => (await env.DB.prepare("SELECT * FROM reviews").all()).results;

it("новий відгук чекає перевірки й не з'являється на сайті", async () => {
	const res = await sendReview(REVIEW);
	expect(res.status).toBe(200);
	expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://itcodecraft.tech");
	await sendReview(REVIEW); // повтор після обриву зв'язку
	const saved = await savedReviews();
	expect(saved).toHaveLength(1);
	expect(saved[0]).toMatchObject({ status: "new", phone: "+380670000000", pages: "" });
	expect(await (await listReviews("roblox")).json()).toEqual({ items: [] });
});

it("на сайт віддає лише опубліковане для цієї сторінки й без телефону", async () => {
	await sendReview(REVIEW);
	await env.DB.prepare("UPDATE reviews SET status = 'published', pages = ',home,roblox,'").run();
	const body = await (await listReviews("roblox")).text();
	expect(JSON.parse(body)).toMatchObject({ items: [{ name: "Тест", rating: 5 }] });
	expect(body).not.toContain("38067");
	expect(body).not.toContain("phone");
	expect(await (await listReviews("scratch")).json()).toEqual({ items: [] });
	expect(await (await listReviews("%25")).json()).toEqual({ items: [] });
});

it("відхиляє неповні відгуки, відгуки без згоди, чужі сайти й спам", async () => {
	const bad = [
		{ consent: false },
		{ phone: "123" },
		{ rating: 6 },
		{ rating: "5" },
		{ text: "коротко" },
		{ text: "а".repeat(1001) },
		{ name: "" },
	];
	const codes = await Promise.all(
		bad.map(async (b) => (await sendReview({ ...REVIEW, ...b })).status),
	);
	expect(codes).toEqual(bad.map(() => 400));
	expect((await sendReview(REVIEW, { Origin: "https://evil.example" })).status).toBe(403);
	// Боту відповідаємо «добре», але нічого не зберігаємо
	expect((await sendReview({ ...REVIEW, website: "x" })).status).toBe(200);
	expect(await savedReviews()).toHaveLength(0);
});

const addReview = (status: string, at: number) =>
	env.DB.prepare(
		`INSERT INTO reviews (created_at, name, phone, course, rating, text, status, reviewed_at)
		 VALUES (0, 'Тест', '+380670000000', 'Roblox', 5, ?, ?, ?)`,
	).bind(`${status}${at}`, status, at);

it("видаляє відхилені відгуки через 90 днів, опубліковані лишає", async () => {
	await env.DB.batch([
		addReview("rejected", 1),
		addReview("rejected", Date.now()),
		addReview("published", 1),
	]);
	await worker.scheduled(createScheduledController({ scheduledTime: new Date() }));
	expect((await savedReviews()).map((r) => r.status)).toEqual(["rejected", "published"]);
});

const post = (path: string, data: unknown, headers: Record<string, string> = {}) =>
	exports.default.fetch(`https://events.example.com${path}`, {
		method: "POST",
		headers: {
			Origin: "https://itcodecraft.tech",
			"User-Agent": UA,
			"CF-Connecting-IP": `10.0.1.${++ip}`,
			...headers,
		},
		body: JSON.stringify(data),
	});
const all = async (table: string) => (await env.DB.prepare(`SELECT * FROM ${table}`).all()).results;
const LEAD = {
	form: "lead",
	path: "/roblox/?utm=1",
	name: "Тест",
	phone: "+38 067 000 00 00",
	course: "Roblox",
	reason: "HTTP 500 for a@b.com",
};

it("зберігає контакти з форми, що не надіслалася, один раз", async () => {
	expect((await post("/failed-form", LEAD)).status).toBe(204);
	await post("/failed-form", LEAD);
	const saved = await all("failed_forms");
	expect(saved).toHaveLength(1);
	expect(saved[0]).toMatchObject({
		path: "/roblox/",
		phone: "+380670000000",
		reason: "HTTP 500 for [контакт]",
		done_at: null,
	});
});

it("не приймає збої без контактів, з чужих сайтів і від ботів", async () => {
	expect((await post("/failed-form", { ...LEAD, phone: "12" })).status).toBe(400);
	expect((await post("/failed-form", { ...LEAD, form: "x" })).status).toBe(400);
	expect((await post("/failed-form", LEAD, { Origin: "https://evil.example" })).status).toBe(403);
	expect((await post("/error", { path: "/" })).status).toBe(400);
	await post("/error", { path: "/", message: "x" }, { "User-Agent": "Googlebot" });
	expect(await all("failed_forms")).toHaveLength(0);
	expect(await all("js_errors")).toHaveLength(0);
});

it("групує однакові помилки JavaScript і прибирає контакти", async () => {
	const error = { path: "/?phone=1", message: "Bad value +380670000000", source: "/a.js:1" };
	await post("/error", error);
	await post("/error", error);
	expect(await all("js_errors")).toMatchObject([
		{ hits: 2, path: "/", message: "Bad value [контакт]", browser: "Safari, iOS" },
	]);
	expect(browserName("Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537 Edg/140")).toBe(
		"Edge, Windows",
	);
});

it("видаляє журнали через 90 днів", async () => {
	await post("/failed-form", LEAD);
	await post("/error", { path: "/", message: "x" });
	const later = Date.now() + 91 * 86_400_000;
	await worker.scheduled(createScheduledController({ scheduledTime: new Date(later) }));
	expect(await all("failed_forms")).toHaveLength(0);
	expect(await all("js_errors")).toHaveLength(0);
});
