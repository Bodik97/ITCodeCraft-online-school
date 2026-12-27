import { aggregateLeads } from "./data.ts";
import type { Row } from "./data.ts";
import type { SiteSummary } from "./site.ts";

/** Вигадані дані лише для локального перегляду (localhost без ключів Google). */
export function demoSummary(from: string, to: string) {
	let seed = 7;
	const rnd = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
	const days: Array<string> = [];
	for (
		const d = new Date(`${from}T00:00:00Z`);
		d <= new Date(`${to}T00:00:00Z`);
		d.setUTCDate(d.getUTCDate() + 1)
	) {
		days.push(d.toISOString().slice(0, 10));
	}
	const sources: Array<[string, string, number]> = [
		["google", "cpc", 0.34],
		["google", "organic", 0.22],
		["facebook", "paid_social", 0.18],
		["instagram", "social", 0.1],
		["(direct)", "(none)", 0.12],
		["t.me", "referral", 0.04],
	];
	const courses = ["Roblox", "Minecraft", "Scratch", "Full-Stack"];
	const statuses = ["", "", "Додзвонилися", "Пробний урок", "Пробний урок", "Оплата"];
	const leads: Array<Row> = [];
	const spend: Array<Row> = [];
	const daily = days.map((date) => {
		const sessions = Math.round(120 + rnd() * 80);
		const n = Math.round(sessions * (0.015 + rnd() * 0.015));
		for (let i = 0; i < n; i++) {
			let r = rnd();
			const [s, m] = sources.find(([, , w]) => (r -= w) < 0) ?? sources[0];
			const st = statuses[Math.floor(rnd() * statuses.length)];
			leads.push({
				Date: date,
				Course: courses[Math.floor(rnd() * courses.length)],
				Source: s,
				Medium: m,
				Campaign: m === "cpc" ? "search_courses" : m === "paid_social" ? "fb_parents" : "",
				Status: st,
				Amount: st === "Оплата" ? "5600" : "",
				LandingPage: rnd() > 0.5 ? "/" : "/roblox/",
			});
		}
		spend.push(
			{
				Date: date,
				Source: "google",
				Medium: "cpc",
				Campaign: "search_courses",
				Spend: String(Math.round(700 + rnd() * 300)),
			},
			{
				Date: date,
				Source: "facebook",
				Medium: "paid_social",
				Campaign: "fb_parents",
				Spend: String(Math.round(400 + rnd() * 200)),
			},
		);
		return { date, sessions, users: Math.round(sessions * 0.85), keyEvents: n };
	});
	const totalSessions = daily.reduce((a, d) => a + d.sessions, 0);
	return {
		from,
		to,
		errors: [],
		site: demoSite(daily, sources, leads),
		traffic: {
			daily,
			channels: sources.map(([s, m, w]) => ({
				key: `${s} / ${m}`,
				sessions: Math.round(totalSessions * w),
				keyEvents: leads.filter((l) => l.Source === s).length,
			})),
			pages: (
				[
					["/", 0.45, 0.62],
					["/roblox/", 0.22, 0.58],
					["/minecraft/", 0.14, 0.55],
					["/scratch/", 0.1, 0.6],
					["/fullstack/", 0.09, 0.66],
				] satisfies Array<[string, number, number]>
			).map(([key, w, e]) => ({
				key,
				sessions: Math.round(totalSessions * w),
				engagement: e,
				keyEvents: Math.round(leads.length * w),
			})),
			devices: [
				{
					key: "mobile",
					sessions: Math.round(totalSessions * 0.71),
					keyEvents: Math.round(leads.length * 0.62),
				},
				{
					key: "desktop",
					sessions: Math.round(totalSessions * 0.26),
					keyEvents: Math.round(leads.length * 0.35),
				},
				{
					key: "tablet",
					sessions: Math.round(totalSessions * 0.03),
					keyEvents: Math.round(leads.length * 0.03),
				},
			],
		},
		leads: aggregateLeads(leads, spend, from, to),
	};
}

function demoSite(
	daily: Array<{ date: string; sessions: number; keyEvents: number }>,
	sources: Array<[string, string, number]>,
	leads: Array<Row>,
): SiteSummary {
	const visits = daily.reduce((a, d) => a + d.sessions, 0);
	const part = (w: number) => Math.round(visits * w);
	const by = (key: string, value: string) => leads.filter((l) => l[key] === value).length;
	const steps = ["hero", "why", "results", "testimonials", "faq", "register"];
	return {
		since: daily[0]?.date ?? null,
		total: {
			visits,
			views: part(1.7),
			formViews: part(0.31),
			formStarts: part(0.06),
			leadVisits: leads.length,
			leads: leads.length,
			failed: 2,
		},
		daily: daily.map((d) => ({ date: d.date, visits: d.sessions, leads: d.keyEvents })),
		sources: sources.map(([s, m, w]) => ({
			key: s === "(direct)" ? "Прямий захід" : `${s} / ${m}`,
			visits: part(w),
			leads: by("Source", s),
		})),
		campaigns: ["search_courses", "fb_parents"].map((key, i) => ({
			key,
			visits: part(i ? 0.18 : 0.34),
			leads: by("Campaign", key),
		})),
		pages: ["/", "/roblox/", "/minecraft/", "/scratch/", "/fullstack/"].map((key, i) => ({
			key,
			visits: part(0.5 / (i + 1)),
			formViews: part(0.2 / (i + 1)),
			formStarts: part(0.05 / (i + 1)),
			leads: Math.round(leads.length / (i + 2)),
		})),
		devices: [
			{ key: "mobile", visits: part(0.71), leads: Math.round(leads.length * 0.62) },
			{ key: "desktop", visits: part(0.29), leads: Math.round(leads.length * 0.38) },
		],
		courses: ["Roblox", "Minecraft", "Scratch", "Full-Stack"].map((key) => ({
			key,
			n: by("Course", key),
		})),
		buttons: [
			{ key: "/ · Записатися", n: part(0.09) },
			{ key: "/roblox/ · Безоплатний урок", n: part(0.05) },
		],
		formErrors: [
			{ key: "phone", n: part(0.02) },
			{ key: "name", n: part(0.006) },
		],
		sections: ["/", "/roblox/"].flatMap((path) =>
			steps.map((key, i) => {
				const share = 1 - i * 0.14;
				return { path, key, share, visits: Math.round(part(0.4) * share) };
			}),
		),
	};
}
