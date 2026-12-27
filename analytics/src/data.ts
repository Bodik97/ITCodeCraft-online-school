/**
 * Перетворення сирих даних на підсумки для дашборда.
 * Сюди потрапляють рядки таблиці заявок, але назовні виходять ЛИШЕ агрегати:
 * імена, телефони й email не читаються й не повертаються.
 */

export type Row = Record<string, string>;

/** Перша наявна колонка з переліку можливих назв (без урахування регістру). */
export function pick(row: Row, names: Array<string>): string {
	const keys = Object.keys(row);
	for (const n of names) {
		const k = keys.find((key) => key.trim().toLowerCase() === n.toLowerCase());
		if (k && row[k] !== "") {
			return row[k].trim();
		}
	}
	return "";
}

const COLS = {
	date: ["Date", "Дата", "Timestamp", "Час", "Created", "Створено"],
	course: ["Course", "Курс"],
	form: ["FormID", "Форма"],
	source: ["Source", "Джерело"],
	medium: ["Medium", "Канал"],
	campaign: ["Campaign", "Кампанія"],
	landing: ["LandingPage", "Сторінка входу"],
	status: ["Status", "Статус"],
	amount: ["Amount", "Сума", "Оплата"],
	spend: ["Spend", "Витрати", "Сума", "Amount"],
};

/** Дата з таблиці → YYYY-MM-DD. Підтримує ISO, дд.мм.рррр і серійні номери Google Sheets. */
export function toIsoDate(value: string): string {
	const v = value.trim();
	if (!v) {
		return "";
	}
	let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
	if (m) {
		return `${m[1]}-${m[2]}-${m[3]}`;
	}
	m = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
	if (m) {
		return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
	}
	if (/^\d{5}(\.\d+)?$/.test(v)) {
		const d = new Date(Date.UTC(1899, 11, 30) + Number(v) * 86_400_000);
		return d.toISOString().slice(0, 10);
	}
	const d = new Date(v);
	return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

const num = (s: string): number => {
	const n = Number(s.replaceAll(/\s/g, "").replace(",", "."));
	return Number.isFinite(n) ? n : 0;
};

/** Статус ліда → етап воронки (0 нова … 3 оплата). Порожньо = нова заявка. */
export function stage(status: string): number {
	const s = status.toLowerCase();
	if (/оплат|paid|купив|придбав|клієнт/.test(s)) {
		return 3;
	}
	if (/пробн|trial|урок|відвідав/.test(s)) {
		return 2;
	}
	if (/дзвон|контакт|зв'яз|звʼяз|called|contacted|записан/.test(s)) {
		return 1;
	}
	return 0;
}

export const sourceLabel = (source: string, medium: string): string =>
	source ? (medium && medium !== "(none)" ? `${source} / ${medium}` : source) : "(невідомо)";

type Bucket = {
	leads: number;
	contacted: number;
	trials: number;
	paid: number;
	revenue: number;
	spend: number;
};
const empty = (): Bucket => ({ leads: 0, contacted: 0, trials: 0, paid: 0, revenue: 0, spend: 0 });

export function aggregateLeads(rows: Array<Row>, spendRows: Array<Row>, from: string, to: string) {
	const byDate = new Map<string, Bucket>();
	const bySource = new Map<string, Bucket>();
	const byCourse = new Map<string, Bucket>();
	const byCampaign = new Map<string, Bucket>();
	const byLanding = new Map<string, number>();
	const total = empty();
	let withSource = 0;
	let undated = 0;

	const add = (map: Map<string, Bucket>, key: string, fn: (b: Bucket) => void) => {
		const b = map.get(key) ?? empty();
		fn(b);
		map.set(key, b);
	};

	for (const r of rows) {
		const date = toIsoDate(pick(r, COLS.date));
		if (!date) {
			undated++;
			continue;
		}
		if (date < from || date > to) {
			continue;
		}
		const src = pick(r, COLS.source);
		const med = pick(r, COLS.medium);
		const st = stage(pick(r, COLS.status));
		const rev = st >= 3 ? num(pick(r, COLS.amount)) : 0;
		const apply = (b: Bucket) => {
			b.leads++;
			if (st >= 1) {
				b.contacted++;
			}
			if (st >= 2) {
				b.trials++;
			}
			if (st >= 3) {
				b.paid++;
			}
			b.revenue += rev;
		};
		apply(total);
		if (src) {
			withSource++;
		}
		add(byDate, date, apply);
		add(bySource, sourceLabel(src, med), apply);
		add(byCourse, pick(r, COLS.course) || pick(r, COLS.form) || "(невідомо)", apply);
		const camp = pick(r, COLS.campaign);
		if (camp) {
			add(byCampaign, camp, apply);
		}
		const lp = pick(r, COLS.landing);
		if (lp) {
			byLanding.set(lp, (byLanding.get(lp) ?? 0) + 1);
		}
	}

	for (const r of spendRows) {
		const date = toIsoDate(pick(r, COLS.date));
		if (!date || date < from || date > to) {
			continue;
		}
		const amount = num(pick(r, COLS.spend));
		const src = pick(r, COLS.source);
		total.spend += amount;
		add(byDate, date, (b) => (b.spend += amount));
		add(bySource, sourceLabel(src, pick(r, COLS.medium)), (b) => (b.spend += amount));
		const camp = pick(r, COLS.campaign);
		if (camp) {
			add(byCampaign, camp, (b) => (b.spend += amount));
		}
	}

	const list = (map: Map<string, Bucket>) =>
		[...map.entries()]
			.map(([key, b]) => ({ key, ...b }))
			.sort((a, b) => b.leads - a.leads || b.spend - a.spend);

	return {
		total,
		byDate: [...byDate.entries()]
			.map(([date, b]) => ({ date, ...b }))
			.sort((a, b) => a.date.localeCompare(b.date)),
		bySource: list(bySource),
		byCourse: list(byCourse),
		byCampaign: list(byCampaign).slice(0, 30),
		byLanding: [...byLanding.entries()]
			.map(([key, leads]) => ({ key, leads }))
			.sort((a, b) => b.leads - a.leads),
		quality: {
			rows: rows.length,
			undated,
			withSourceShare: total.leads ? withSource / total.leads : 0,
			hasStatus: rows.some((r) => pick(r, COLS.status) !== ""),
			hasSpend: spendRows.length > 0,
		},
	};
}

export type LeadSummary = ReturnType<typeof aggregateLeads>;
