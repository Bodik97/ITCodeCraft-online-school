/** Розділ «Помилки»: форми, що не надіслалися, помилки JavaScript і журнал видалених відгуків. */

export async function listLogs(db: D1Database) {
	const [forms, errors, deletions] = await db.batch([
		db.prepare(
			"SELECT * FROM failed_forms ORDER BY done_at IS NOT NULL, created_at DESC LIMIT 200",
		),
		db.prepare(
			`SELECT message, source, path, SUM(hits) AS hits, MAX(last_at) AS last_at,
				GROUP_CONCAT(DISTINCT browser) AS browsers
			 FROM js_errors GROUP BY message, source, path ORDER BY last_at DESC LIMIT 100`,
		),
		db.prepare("SELECT * FROM review_deletions ORDER BY deleted_at DESC LIMIT 100"),
	]);
	return { forms: forms.results, errors: errors.results, deletions: deletions.results };
}

/** Числа біля розділів меню: що чекає на менеджера. */
export async function pendingCounts(db: D1Database) {
	return db
		.prepare(
			`SELECT (SELECT COUNT(*) FROM reviews WHERE status = 'new') AS reviews,
				(SELECT COUNT(*) FROM failed_forms WHERE done_at IS NULL) AS forms`,
		)
		.first<{ reviews: number; forms: number }>();
}

export async function markForm(
	db: D1Database,
	id: number,
	done: boolean,
	email: string,
): Promise<boolean> {
	const { meta } = await db
		.prepare("UPDATE failed_forms SET done_at = ?, done_by = ? WHERE id = ?")
		.bind(done ? Date.now() : null, done ? email : "", id)
		.run();
	return meta.changes > 0;
}
