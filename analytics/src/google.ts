/**
 * Доступ до Google API від імені сервісного акаунта (JWT → OAuth-токен),
 * GA4 Data API (runReport) і Google Sheets API (values.get). Лише читання.
 */

type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };
let tokenCache: { email: string; token: string; exp: number } | null = null;

const SCOPES = [
	"https://www.googleapis.com/auth/analytics.readonly",
	"https://www.googleapis.com/auth/spreadsheets.readonly",
].join(" ");

const b64url = (data: string | ArrayBuffer): string => {
	const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
	let bin = "";
	for (const b of bytes) {
		bin += String.fromCharCode(b);
	}
	return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};

function pemToDer(pem: string): ArrayBuffer {
	const b64 = pem.replaceAll(/-----[^-]+-----/g, "").replaceAll(/\s+/g, "");
	const bin = atob(b64);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		out[i] = bin.charCodeAt(i);
	}
	return out.buffer;
}

export function parseServiceAccount(json: string): ServiceAccount {
	const raw: unknown = JSON.parse(json);
	const sa: Partial<ServiceAccount> = typeof raw === "object" && raw !== null ? raw : {};
	if (!sa.client_email || !sa.private_key) {
		throw new Error("GOOGLE_SA_KEY: немає client_email або private_key");
	}
	return { client_email: sa.client_email, private_key: sa.private_key, token_uri: sa.token_uri };
}

async function accessToken(sa: ServiceAccount): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	if (tokenCache && tokenCache.email === sa.client_email && tokenCache.exp - 60 > now) {
		return tokenCache.token;
	}

	const tokenUri = sa.token_uri ?? "https://oauth2.googleapis.com/token";
	const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
	const claims = b64url(
		JSON.stringify({
			iss: sa.client_email,
			scope: SCOPES,
			aud: tokenUri,
			iat: now,
			exp: now + 3600,
		}),
	);
	const key = await crypto.subtle.importKey(
		"pkcs8",
		pemToDer(sa.private_key),
		{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
		false,
		["sign"],
	);
	const sig = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		key,
		new TextEncoder().encode(`${header}.${claims}`),
	);
	const res = await fetch(tokenUri, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
			assertion: `${header}.${claims}.${b64url(sig)}`,
		}),
	});
	if (!res.ok) {
		throw new Error(`Google OAuth: HTTP ${res.status}`);
	}
	const body: { access_token: string; expires_in: number } = await res.json();
	tokenCache = { email: sa.client_email, token: body.access_token, exp: now + body.expires_in };
	return body.access_token;
}

export type Ga4Row = Record<string, string>;

/** GA4 runReport → масив рядків {вимір/метрика: значення}. */
export async function ga4Report(
	sa: ServiceAccount,
	propertyId: string,
	body: {
		dateRanges: Array<{ startDate: string; endDate: string }>;
		dimensions: Array<string>;
		metrics: Array<string>;
		dimensionFilter?: unknown;
	},
): Promise<Array<Ga4Row>> {
	const token = await accessToken(sa);
	const res = await fetch(
		`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`,
		{
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({
				dateRanges: body.dateRanges,
				dimensions: body.dimensions.map((name) => ({ name })),
				metrics: body.metrics.map((name) => ({ name })),
				dimensionFilter: body.dimensionFilter,
				limit: 100_000,
			}),
		},
	);
	if (!res.ok) {
		throw new Error(`GA4: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
	}
	const data: {
		rows?: Array<{
			dimensionValues: Array<{ value: string }>;
			metricValues: Array<{ value: string }>;
		}>;
	} = await res.json();
	return (data.rows ?? []).map((r) => {
		const row: Ga4Row = {};
		body.dimensions.forEach((d, i) => (row[d] = r.dimensionValues[i]?.value ?? ""));
		body.metrics.forEach((m, i) => (row[m] = r.metricValues[i]?.value ?? "0"));
		return row;
	});
}

/** Аркуш Google Таблиці → масив об'єктів за заголовками першого рядка. */
export async function sheetRows(
	sa: ServiceAccount,
	sheetId: string,
	sheetName: string,
): Promise<Array<Record<string, string>>> {
	const token = await accessToken(sa);
	const range = encodeURIComponent(`'${sheetName.replaceAll("'", "''")}'`);
	const res = await fetch(
		`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
		{ headers: { Authorization: `Bearer ${token}` } },
	);
	if (res.status === 400) {
		return [];
	} // аркуша з такою назвою немає
	if (!res.ok) {
		throw new Error(`Sheets: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
	}
	const data: { values?: Array<Array<unknown>> } = await res.json();
	const [head = [], ...rows] = data.values ?? [];
	const keys = head.map((h) => String(h).trim());
	return rows.map((r) =>
		Object.fromEntries(
			keys.map((k, i) => [k, r[i] === null || r[i] === undefined ? "" : String(r[i])]),
		),
	);
}
