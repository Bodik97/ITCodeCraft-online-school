import { createScheduledController } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import schema from "../../migrations/0001_events.sql?raw";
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
	const sql = schema.replaceAll(/--.*$/gm, "");
	await env.DB.batch(
		sql
			.split(";")
			.filter((s) => s.trim())
			.map((s) => env.DB.prepare(s)),
	);
	await env.DB.prepare("DELETE FROM events").run();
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
