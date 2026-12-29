/** Відгуки: прийом із форми /reviews/ та видача перевірених для сторінок сайту. */

const PAGE = /^[a-z]{2,20}$/;
const PUBLIC_LIMIT = 12;

export type NewReview = {
	name: string;
	role: string;
	phone: string;
	course: string;
	rating: number;
	text: string;
};

/** Поля запиту до перевірки: значення можуть бути будь-якими. */
type Raw = {
	name?: unknown;
	role?: unknown;
	phone?: unknown;
	course?: unknown;
	rating?: unknown;
	text?: unknown;
	consent?: unknown;
	website?: unknown;
};
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);

const line = (value: unknown): string =>
	typeof value === "string"
		? value
				.replaceAll(/[\p{Cc}\p{Cf}]/gu, " ")
				.replaceAll(/\s+/g, " ")
				.trim()
		: "";
const between = (s: string, min: number, max: number) => s.length >= min && s.length <= max;

/** `null` — дані не пройшли перевірку; `"spam"` — заповнено приховане поле. */
export function cleanReview(body: string): NewReview | "spam" | null {
	let raw: unknown;
	try {
		raw = JSON.parse(body);
	} catch {
		return null;
	}
	if (!isObject(raw)) {
		return null;
	}
	if (line(raw.website)) {
		return "spam";
	}
	const review = {
		name: line(raw.name),
		role: line(raw.role),
		phone: line(raw.phone).replaceAll(/[^\d+]/g, ""),
		course: line(raw.course),
		rating: typeof raw.rating === "number" ? raw.rating : 0,
		text: line(raw.text),
	};
	const ok =
		raw.consent === true &&
		between(review.name, 2, 30) &&
		between(review.role, 0, 60) &&
		/^\+?\d{10,15}$/.test(review.phone) &&
		between(review.course, 1, 40) &&
		[1, 2, 3, 4, 5].includes(review.rating) &&
		between(review.text, 20, 1000);
	return ok ? review : null;
}

/** Повторне надсилання того самого відгуку (обрив зв'язку) другого запису не створює. */
export async function saveReview(db: D1Database, r: NewReview): Promise<void> {
	await db
		.prepare(
			`INSERT INTO reviews (created_at, name, role, phone, course, rating, text)
			 SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
			 WHERE NOT EXISTS (SELECT 1 FROM reviews WHERE phone = ?4 AND text = ?7)`,
		)
		.bind(Date.now(), r.name, r.role, r.phone, r.course, r.rating, r.text)
		.run();
}

/** Лише перевірені відгуки й лише поля, які видно на сайті. Телефон сюди не потрапляє. */
export async function publishedReviews(db: D1Database, page: string): Promise<Array<unknown>> {
	if (!PAGE.test(page)) {
		return [];
	}
	const { results } = await db
		.prepare(
			`SELECT id, name, role, course, rating, text FROM reviews
			 WHERE status = 'published' AND instr(pages, ?) > 0
			 ORDER BY created_at DESC LIMIT ?`,
		)
		.bind(`,${page},`, PUBLIC_LIMIT)
		.all();
	return results;
}
