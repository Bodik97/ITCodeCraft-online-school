/** Підсумки власного збору подій (база D1, таблиця events). Лише агрегати. */

type Num = number;
type Totals = {
	visits: Num;
	views: Num;
	formViews: Num;
	formStarts: Num;
	leadVisits: Num;
	leads: Num;
	failed: Num;
};
type Split = { key: string; visits: Num; leads: Num };
type PageRow = Split & { formViews: Num; formStarts: Num };
type Count = { key: string; n: Num };

export type SiteSummary = {
	since: string | null;
	total: Totals;
	daily: Array<{ date: string; visits: Num; leads: Num }>;
	sources: Array<Split>;
	campaigns: Array<Split>;
	pages: Array<PageRow>;
	devices: Array<Split>;
	courses: Array<Count>;
	buttons: Array<Count>;
	formErrors: Array<Count>;
	sections: Array<{ path: string; key: string; share: Num; visits: Num }>;
};

const EMPTY: Totals = {
	visits: 0,
	views: 0,
	formViews: 0,
	formStarts: 0,
	leadVisits: 0,
	leads: 0,
	failed: 0,
};

/** ?3 — шлях сторінки або порожній рядок (увесь сайт). */
const ON_PAGE = "(?3 = '' OR path = ?3)";
const visitsWith = (name: string) => `COUNT(DISTINCT CASE WHEN name = '${name}' THEN sid END)`;
const split = (key: string, where = "") => `
	SELECT ${key} AS key, COUNT(DISTINCT sid) AS visits, ${visitsWith("lead")} AS leads
	FROM events WHERE day BETWEEN ?1 AND ?2 AND ${ON_PAGE} ${where}
	GROUP BY 1 ORDER BY visits DESC, key LIMIT 30`;
const count = (name: string, key: string, value: string) => `
	SELECT ${key} AS key, ${value} AS n FROM events
	WHERE name = '${name}' AND day BETWEEN ?1 AND ?2 AND ${ON_PAGE}
	GROUP BY 1 ORDER BY n DESC, key LIMIT 30`;

const SOURCE = `CASE WHEN source = '' THEN '(невідомо)'
	WHEN source = '(direct)' THEN 'Прямий захід'
	WHEN medium = '' THEN source ELSE source || ' / ' || medium END`;

export async function siteSummary(
	db: D1Database,
	from: string,
	to: string,
	page = "",
): Promise<SiteSummary> {
	const q = <T>(sql: string) => db.prepare(sql).bind(from, to, page).all<T>();
	const [
		since,
		total,
		daily,
		sources,
		campaigns,
		pages,
		devices,
		courses,
		buttons,
		errors,
		sections,
	] = await Promise.all([
		db.prepare("SELECT MIN(day) AS day FROM events").first<{ day: string | null }>(),
		q<Totals>(`
				SELECT COUNT(DISTINCT sid) AS visits,
					COUNT(CASE WHEN name = 'pageview' THEN 1 END) AS views,
					${visitsWith("form_view")} AS formViews,
					${visitsWith("form_start")} AS formStarts,
					${visitsWith("lead")} AS leadVisits,
					COUNT(CASE WHEN name = 'lead' THEN 1 END) AS leads,
					COUNT(CASE WHEN name = 'lead_failed' THEN 1 END) AS failed
				FROM events WHERE day BETWEEN ?1 AND ?2 AND ${ON_PAGE}`),
		q<SiteSummary["daily"][number]>(`
				SELECT day AS date, COUNT(DISTINCT sid) AS visits,
					COUNT(CASE WHEN name = 'lead' THEN 1 END) AS leads
				FROM events WHERE day BETWEEN ?1 AND ?2 AND ${ON_PAGE} GROUP BY day ORDER BY day`),
		q<Split>(split(SOURCE)),
		q<Split>(split("campaign", "AND campaign <> ''")),
		// Порівняння сторінок — завжди по всьому сайту, без фільтра
		db
			.prepare(`
				SELECT path AS key, COUNT(DISTINCT sid) AS visits,
					${visitsWith("form_view")} AS formViews,
					${visitsWith("form_start")} AS formStarts,
					${visitsWith("lead")} AS leads
				FROM events WHERE day BETWEEN ?1 AND ?2
				GROUP BY path ORDER BY visits DESC, path LIMIT 30`)
			.bind(from, to)
			.all<PageRow>(),
		q<Split>(split("device")),
		q<Count>(count("lead", "CASE WHEN label = '' THEN '(невідомо)' ELSE label END", "COUNT(*)")),
		q<Count>(count("cta_click", "path || ' · ' || label", "COUNT(*)")),
		q<Count>(
			count(
				"form_invalid",
				"CASE label WHEN 'parentName' THEN 'name' ELSE label END",
				"COUNT(DISTINCT sid)",
			),
		),
		q<SiteSummary["sections"][number]>(`
				WITH v AS (
					SELECT path, COUNT(DISTINCT sid) AS n FROM events
					WHERE name = 'pageview' AND day BETWEEN ?1 AND ?2 AND ${ON_PAGE} GROUP BY path
				)
				SELECT e.path AS path, e.section AS key, COUNT(DISTINCT e.sid) AS visits,
					MIN(1.0, COUNT(DISTINCT e.sid) * 1.0 / v.n) AS share
				FROM events e JOIN v ON v.path = e.path
				WHERE e.name = 'section_view' AND e.day BETWEEN ?1 AND ?2
				GROUP BY e.path, e.section ORDER BY v.n DESC, e.path, visits DESC LIMIT 200`),
	]);
	return {
		since: since?.day ?? null,
		total: total.results[0] ?? EMPTY,
		daily: daily.results,
		sources: sources.results,
		campaigns: campaigns.results,
		pages: pages.results,
		devices: devices.results,
		courses: courses.results,
		buttons: buttons.results,
		formErrors: errors.results,
		sections: sections.results,
	};
}
