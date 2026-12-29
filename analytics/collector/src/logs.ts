/** Збої сайту: форми, які не надіслалися (з контактами), і помилки JavaScript (без них). */
import { kyivDay, path, text } from "./validate.ts";

/** Поля запиту до перевірки: значення можуть бути будь-якими. */
type Raw = {
	form?: unknown;
	path?: unknown;
	name?: unknown;
	phone?: unknown;
	email?: unknown;
	course?: unknown;
	details?: unknown;
	reason?: unknown;
	message?: unknown;
	source?: unknown;
};

function parse(body: string): Raw | null {
	try {
		const raw: unknown = JSON.parse(body);
		return typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : null;
	} catch {
		return null;
	}
}

/** Рядок без керівних символів. Контакти лишаються: заради них запис і створюється. */
const line = (value: unknown, max: number): string =>
	typeof value === "string"
		? value
				.replaceAll(/[\p{Cc}\p{Cf}]/gu, " ")
				.trim()
				.slice(0, max)
		: "";

/** `false` — без телефону чи email запис не допоможе знайти людину. */
export async function saveFailedForm(db: D1Database, body: string): Promise<boolean> {
	const raw = parse(body);
	if (!raw || (raw.form !== "lead" && raw.form !== "review")) {
		return false;
	}
	const phone = line(raw.phone, 40).replaceAll(/[^\d+]/g, "");
	const email = line(raw.email, 120);
	if (!/^\+?\d{9,15}$/.test(phone) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		return false;
	}
	// Людина часто натискає «Надіслати» кілька разів — тримаємо один необроблений запис
	await db
		.prepare(
			`INSERT INTO failed_forms (created_at, form, path, name, phone, email, course, details, reason)
			 SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
			 WHERE NOT EXISTS (
				SELECT 1 FROM failed_forms WHERE done_at IS NULL
					AND form = ?2 AND phone = ?5 AND email = ?6 AND course = ?7 AND details = ?8
			 )`,
		)
		.bind(
			Date.now(),
			raw.form,
			path(raw.path) || "/",
			line(raw.name, 80),
			phone,
			email,
			line(raw.course, 80),
			line(raw.details, 1200),
			text(raw.reason, 200),
		)
		.run();
	return true;
}

/** Лише назва браузера й системи, а не весь User-Agent. */
export function browserName(ua: string): string {
	const find = (list: Array<[RegExp, string]>) => list.find(([re]) => re.test(ua))?.[1] ?? "Інше";
	const browser = find([
		[/Edg/, "Edge"],
		[/OPR\//, "Opera"],
		[/SamsungBrowser/, "Samsung Internet"],
		[/FBAN|FBAV|Instagram/, "Facebook/Instagram"],
		[/Firefox|FxiOS/, "Firefox"],
		[/Chrome|CriOS/, "Chrome"],
		[/Safari/, "Safari"],
	]);
	const system = find([
		[/iPhone|iPad/, "iOS"],
		[/Android/, "Android"],
		[/Windows/, "Windows"],
		[/Mac OS/, "macOS"],
		[/Linux/, "Linux"],
	]);
	return `${browser}, ${system}`;
}

export async function saveJsError(db: D1Database, body: string, ua: string): Promise<boolean> {
	const raw = parse(body);
	const message = text(raw?.message, 300);
	const page = path(raw?.path);
	if (!raw || !message || !page) {
		return false;
	}
	const now = Date.now();
	await db
		.prepare(
			`INSERT INTO js_errors (day, path, message, source, browser, last_at)
			 VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT (day, path, message, source, browser)
			 DO UPDATE SET hits = hits + 1, last_at = excluded.last_at`,
		)
		.bind(kyivDay(now), page, message, text(raw.source, 200), browserName(ua), now)
		.run();
	return true;
}
