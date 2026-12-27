/**
 * Перевірка токена Cloudflare Access (заголовок Cf-Access-Jwt-Assertion).
 * Access уже пускає лише дозволених людей; ця перевірка — другий замок на випадок,
 * якщо застосунок Access вимкнуть або Worker відкриють за іншою адресою.
 */

type Jwk = JsonWebKey & { kid?: string };
let certCache: { domain: string; keys: Array<Jwk>; at: number } | null = null;

const b64url = (s: string): Uint8Array<ArrayBuffer> => {
	const bin = atob(
		s.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (s.length % 4)) % 4),
	);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		out[i] = bin.charCodeAt(i);
	}
	return out;
};

function parseJson<T>(part: string): T {
	const value: unknown = JSON.parse(new TextDecoder().decode(b64url(part)));
	if (typeof value !== "object" || value === null) {
		throw new Error("bad token");
	}
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- поля перевіряються нижче
	return value as T;
}

async function getKeys(teamDomain: string): Promise<Array<Jwk>> {
	if (certCache && certCache.domain === teamDomain && Date.now() - certCache.at < 3_600_000) {
		return certCache.keys;
	}
	const res = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
	if (!res.ok) {
		throw new Error(`Access certs: HTTP ${res.status}`);
	}
	const body: { keys?: Array<Jwk> } = await res.json();
	const keys = body.keys ?? [];
	certCache = { domain: teamDomain, keys, at: Date.now() };
	return keys;
}

export type AccessIdentity = { email: string };

export async function verifyAccess(
	request: Request,
	teamDomain: string,
	aud: string,
): Promise<AccessIdentity | null> {
	const token = request.headers.get("Cf-Access-Jwt-Assertion");
	if (!token) {
		return null;
	}
	const parts = token.split(".");
	if (parts.length !== 3) {
		return null;
	}
	const [h, p, s] = parts;

	let header: { kid?: string; alg?: string };
	let payload: {
		aud?: string | Array<string>;
		exp?: number;
		nbf?: number;
		iss?: string;
		email?: string;
	};
	try {
		header = parseJson<typeof header>(h);
		payload = parseJson<typeof payload>(p);
	} catch {
		return null;
	}
	if (header.alg !== "RS256") {
		return null;
	}

	const jwk = (await getKeys(teamDomain)).find((k) => k.kid === header.kid);
	if (!jwk) {
		return null;
	}
	const key = await crypto.subtle.importKey(
		"jwk",
		jwk,
		{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
		false,
		["verify"],
	);
	const ok = await crypto.subtle.verify(
		"RSASSA-PKCS1-v1_5",
		key,
		b64url(s),
		new TextEncoder().encode(`${h}.${p}`),
	);
	if (!ok) {
		return null;
	}

	const now = Math.floor(Date.now() / 1000);
	const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
	if (!auds.includes(aud)) {
		return null;
	}
	if (!payload.exp || payload.exp < now) {
		return null;
	}
	if (payload.nbf && payload.nbf > now + 60) {
		return null;
	}
	if (payload.iss !== `https://${teamDomain}`) {
		return null;
	}
	return { email: payload.email ?? "" };
}
