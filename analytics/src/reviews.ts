/** Модерація відгуків: менеджер перевіряє автора й вирішує, де показувати відгук. */

const STATUSES = ["new", "published", "rejected"] as const;
type Status = (typeof STATUSES)[number];
/** Сторінки сайту з блоком відгуків. Ті самі ключі сайт передає у `?page=`. */
const PAGES = new Set(["home", "roblox", "minecraft", "scratch", "fullstack"]);
const LIST_LIMIT = 200;

type ReviewRow = {
	id: number;
	created_at: number;
	name: string;
	role: string;
	phone: string;
	course: string;
	rating: number;
	text: string;
	status: Status;
	pages: string;
	reviewed_at: number | null;
	reviewed_by: string;
};

const isStatus = (v: unknown): v is Status => STATUSES.some((s) => s === v);

export async function listReviews(db: D1Database, statusParam: string | null) {
	const status = isStatus(statusParam) ? statusParam : "new";
	const [list, counts] = await db.batch<ReviewRow & { n: number }>([
		db
			.prepare("SELECT * FROM reviews WHERE status = ? ORDER BY created_at DESC LIMIT ?")
			.bind(status, LIST_LIMIT),
		db.prepare("SELECT status, COUNT(*) AS n FROM reviews GROUP BY status"),
	]);
	return {
		items: list.results.map((r) => ({ ...r, pages: r.pages.split(",").filter(Boolean) })),
		counts: Object.fromEntries(
			STATUSES.map((s) => [s, counts.results.find((c) => c.status === s)?.n ?? 0]),
		),
	};
}

export type Decision = { status: Status; pages: Array<string> };

/** `null` — рішення некоректне (зокрема публікація без жодної сторінки). */
export function parseDecision(raw: unknown): Decision | null {
	if (typeof raw !== "object" || raw === null || !("status" in raw) || !isStatus(raw.status)) {
		return null;
	}
	if (raw.status !== "published") {
		return { status: raw.status, pages: [] };
	}
	const list: Array<unknown> = "pages" in raw && Array.isArray(raw.pages) ? raw.pages : [];
	const pages = [...PAGES].filter((p) => list.includes(p));
	return pages.length > 0 && pages.length === new Set(list).size
		? { status: raw.status, pages }
		: null;
}

export async function decideReview(
	db: D1Database,
	id: number,
	{ status, pages }: Decision,
	email: string,
): Promise<boolean> {
	const { meta } = await db
		.prepare(
			"UPDATE reviews SET status = ?, pages = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?",
		)
		.bind(status, pages.length ? `,${pages.join(",")},` : "", Date.now(), email, id)
		.run();
	return meta.changes > 0;
}

/** Видалення й запис у журнал — одна транзакція. Даних автора журнал не зберігає. */
export async function deleteReview(db: D1Database, id: number, email: string): Promise<boolean> {
	const [, deleted] = await db.batch([
		db
			.prepare(
				`INSERT INTO review_deletions
					(deleted_at, deleted_by, review_id, review_created_at, course, rating, status)
				 SELECT ?, ?, id, created_at, course, rating, status FROM reviews WHERE id = ?`,
			)
			.bind(Date.now(), email, id),
		db.prepare("DELETE FROM reviews WHERE id = ?").bind(id),
	]);
	return deleted.meta.changes > 0;
}
