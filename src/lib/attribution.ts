/**
 * Джерело заявки: UTM-мітки, click id реклами, реферер і сторінка входу.
 *
 * Запускається на кожній сторінці (Analytics.astro) і зберігає в localStorage
 * два «дотики»:
 * - first — найперший візит (не перезаписується 90 днів);
 * - last — останній візит із рекламою, UTM або зовнішнім реферером
 *   (прямий захід не перетирає джерело — модель «last non-direct»).
 * Тому UTM не губляться, якщо людина прийшла з реклами на головну, а заявку
 * залишила на сторінці курсу.
 *
 * Тут немає персональних даних — лише маркетингові параметри адреси.
 */

const FIRST_KEY = "itcc_attr_first";
const LAST_KEY = "itcc_attr_last";
const TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_LEN = 200;

export type Touch = {
  source: string;
  medium: string;
  campaign: string;
  term: string;
  content: string;
  gclid: string;
  fbclid: string;
  referrer: string;
  landingPage: string;
  at: number;
};

const clean = (v: string | null | undefined): string =>
  (v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_LEN);

/** Пошуковики, щоб відрізнити органіку від інших сайтів-рефералів. */
const SEARCH_ENGINES: [RegExp, string][] = [
  [/(^|\.)google\./, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)yahoo\./, "yahoo"],
  [/(^|\.)ecosia\.org$/, "ecosia"],
];
const SOCIAL: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|m\.facebook\.com|l\.facebook\.com)$/, "facebook"],
  [/(^|\.)(instagram\.com|l\.instagram\.com)$/, "instagram"],
  [/(^|\.)(t\.me|telegram\.org)$/, "telegram"],
  [/(^|\.)youtube\.com$/, "youtube"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
];

function externalReferrerHost(): string {
  try {
    if (!document.referrer) return "";
    const host = new URL(document.referrer).hostname.replace(/^www\./, "");
    return host && host !== location.hostname.replace(/^www\./, "") ? host : "";
  } catch {
    return "";
  }
}

/** Дотик поточного візиту або null, якщо це прямий захід / внутрішній перехід. */
function currentTouch(): Touch | null {
  const q = new URLSearchParams(location.search);
  const utm = (k: string) => clean(q.get(`utm_${k}`));
  const gclid = clean(q.get("gclid") || q.get("gbraid") || q.get("wbraid"));
  const fbclid = clean(q.get("fbclid"));
  const refHost = externalReferrerHost();

  let source = utm("source");
  let medium = utm("medium");
  if (!source && gclid) { source = "google"; medium = medium || "cpc"; }
  if (!source && fbclid) { source = "facebook"; medium = medium || "paid_social"; }
  if (!source && refHost) {
    const search = SEARCH_ENGINES.find(([re]) => re.test(refHost));
    const social = SOCIAL.find(([re]) => re.test(refHost));
    if (search) { source = search[1]; medium = "organic"; }
    else if (social) { source = social[1]; medium = "social"; }
    else { source = refHost; medium = "referral"; }
  }
  if (!source) return null;

  return {
    source,
    medium,
    campaign: utm("campaign"),
    term: utm("term"),
    content: utm("content"),
    gclid,
    fbclid,
    referrer: refHost,
    landingPage: clean(location.pathname),
    at: Date.now(),
  };
}

function read(key: string): Touch | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const t = JSON.parse(raw) as Touch;
    return t && typeof t.at === "number" && Date.now() - t.at < TTL_MS ? t : null;
  } catch {
    return null;
  }
}

function write(key: string, t: Touch): void {
  try {
    localStorage.setItem(key, JSON.stringify(t));
  } catch {
    // Приватний режим або заборонене сховище — атрибуція просто не збережеться.
  }
}

const DIRECT = (): Touch => ({
  source: "(direct)",
  medium: "(none)",
  campaign: "",
  term: "",
  content: "",
  gclid: "",
  fbclid: "",
  referrer: "",
  landingPage: clean(location.pathname),
  at: Date.now(),
});

/** Викликати на кожній сторінці якомога раніше. */
export function captureAttribution(): void {
  if (typeof window === "undefined") return;
  const touch = currentTouch();
  if (!read(FIRST_KEY)) write(FIRST_KEY, touch ?? DIRECT());
  if (touch) write(LAST_KEY, touch);
}

export type LeadAttribution = {
  Source: string;
  Medium: string;
  Campaign: string;
  Term: string;
  Content: string;
  Gclid: string;
  Fbclid: string;
  Referrer: string;
  LandingPage: string;
  FirstSource: string;
  FirstMedium: string;
  FirstCampaign: string;
};

/** Поля для таблиці заявок. Порожні рядки, якщо даних немає (SSR, заборонене сховище). */
export function getLeadAttribution(): LeadAttribution {
  if (typeof window === "undefined") {
    return { Source: "", Medium: "", Campaign: "", Term: "", Content: "", Gclid: "", Fbclid: "", Referrer: "", LandingPage: "", FirstSource: "", FirstMedium: "", FirstCampaign: "" };
  }
  captureAttribution();
  const first = read(FIRST_KEY) ?? DIRECT();
  const last = read(LAST_KEY) ?? first;
  return {
    Source: last.source,
    Medium: last.medium,
    Campaign: last.campaign,
    Term: last.term,
    Content: last.content,
    Gclid: last.gclid,
    Fbclid: last.fbclid,
    Referrer: last.referrer,
    LandingPage: last.landingPage,
    FirstSource: first.source,
    FirstMedium: first.medium,
    FirstCampaign: first.campaign,
  };
}
