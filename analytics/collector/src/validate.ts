/** Перевірка подій: адреса прийому публічна, тому довіряти вмісту запиту не можна. */

export const EVENT_NAMES = [
	"pageview",
	"section_view",
	"cta_click",
	"form_view",
	"form_start",
	"form_invalid",
	"lead",
	"lead_failed",
] as const;
const NAMES = new Set<string>(EVENT_NAMES);
const DEVICES = new Set(["mobile", "tablet", "desktop"]);
const MAX_EVENTS = 40;

type CleanEvent = { name: string; path: string; section: string; label: string };
export type CleanBatch = {
	sid: string;
	source: string;
	medium: string;
	campaign: string;
	landing: string;
	device: string;
	events: Array<CleanEvent>;
};

/** Поля запиту до перевірки: значення можуть бути будь-якими. */
type Raw = {
	sid?: unknown;
	source?: unknown;
	medium?: unknown;
	campaign?: unknown;
	landing?: unknown;
	device?: unknown;
	events?: unknown;
	name?: unknown;
	path?: unknown;
	section?: unknown;
	label?: unknown;
};
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);

/** Обрізає рядок і прибирає все, що схоже на email чи телефон. */
export function text(value: unknown, max: number): string {
	if (typeof value !== "string") {
		return "";
	}
	return value
		.replaceAll(/\p{Cc}/gu, " ")
		.replaceAll(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[контакт]")
		.replaceAll(/\+?\d[\d\s().-]{7,}\d/g, "[контакт]")
		.trim()
		.slice(0, max);
}

/** Лише шлях сторінки, без параметрів. */
export const path = (value: unknown): string => {
	const p = text(value, 200).split(/[?#]/)[0];
	return p.startsWith("/") ? p : "";
};

export function cleanBatch(body: string): CleanBatch | null {
	let raw: unknown;
	try {
		raw = JSON.parse(body);
	} catch {
		return null;
	}
	if (!isObject(raw) || !Array.isArray(raw.events)) {
		return null;
	}
	const sid = typeof raw.sid === "string" ? raw.sid : "";
	if (!/^[a-z0-9-]{16,40}$/i.test(sid)) {
		return null;
	}
	const events: Array<CleanEvent> = [];
	for (const e of raw.events.slice(0, MAX_EVENTS)) {
		if (!isObject(e) || typeof e.name !== "string" || !NAMES.has(e.name)) {
			continue;
		}
		const p = path(e.path);
		if (p) {
			events.push({
				name: e.name,
				path: p,
				section: text(e.section, 60),
				label: text(e.label, 80),
			});
		}
	}
	if (!events.length) {
		return null;
	}
	const device = typeof raw.device === "string" && DEVICES.has(raw.device) ? raw.device : "";
	return {
		sid,
		source: text(raw.source, 100),
		medium: text(raw.medium, 100),
		campaign: text(raw.campaign, 100),
		landing: path(raw.landing),
		device,
		events,
	};
}

const kyiv = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Europe/Kyiv",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});
/** Дата за київським часом, YYYY-MM-DD. */
export function kyivDay(ts: number): string {
	const parts = Object.fromEntries(kyiv.formatToParts(ts).map((p) => [p.type, p.value]));
	return `${parts.year}-${parts.month}-${parts.day}`;
}
