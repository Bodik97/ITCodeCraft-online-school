/**
 * Власний збір подій сайту → Worker `itcodecraft-events` (analytics/collector) → база D1 → дашборд.
 *
 * Персональні дані сюди не передаються: лише назва події, шлях сторінки, секція,
 * текст кнопки чи назва поля, джерело візиту й тип пристрою. Номер візиту випадковий,
 * живе в sessionStorage вкладки й змінюється після 30 хвилин без дій — cookies немає.
 * Без PUBLIC_ITCC_EVENTS_ENDPOINT нічого не надсилається.
 */
import { FORM_INVALID_EVENT, MODAL_OPEN_EVENT } from "./formEvents";
import { getLeadAttribution } from "./attribution";

export type SiteEvent =
  | "pageview"
  | "section_view"
  | "cta_click"
  | "form_view"
  | "form_start"
  | "form_invalid"
  | "lead"
  | "lead_failed";

type QueuedEvent = { name: SiteEvent; path: string; section?: string; label?: string };
type Visit = {
  sid: string;
  at: number;
  source: string;
  medium: string;
  campaign: string;
  landing: string;
};

const endpoint = import.meta.env.PUBLIC_ITCC_EVENTS_ENDPOINT?.trim() ?? "";
const VISIT_KEY = "itcc_visit";
const IDLE_MS = 30 * 60 * 1000;
const FLUSH_MS = 2000;
const MAX_BATCH = 30;
const FORM_SELECTOR = "form[data-itcc-form]";

let memoryVisit: Visit | null = null;
let queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

/** Браузер просить не відстежувати (Global Privacy Control) — поважаємо. */
const optedOut = (): boolean =>
  (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

const enabled = (): boolean => typeof window !== "undefined" && endpoint !== "" && !optedOut();

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function currentVisit(): Visit {
  let visit = memoryVisit;
  try {
    const raw = sessionStorage.getItem(VISIT_KEY);
    if (raw) visit = JSON.parse(raw) as Visit;
  } catch {
    // Сховище заборонене — візит живе в пам'яті сторінки.
  }
  if (!visit?.sid || Date.now() - visit.at > IDLE_MS) {
    const from = getLeadAttribution();
    visit = {
      sid: newId(),
      at: 0,
      source: from.Source,
      medium: from.Medium,
      campaign: from.Campaign,
      landing: location.pathname,
    };
  }
  visit.at = Date.now();
  memoryVisit = visit;
  try {
    sessionStorage.setItem(VISIT_KEY, JSON.stringify(visit));
  } catch {
    // Див. вище.
  }
  return visit;
}

function device(): string {
  const touch = matchMedia("(pointer: coarse)").matches;
  if (!touch) return "desktop";
  return Math.min(screen.width, screen.height) >= 600 ? "tablet" : "mobile";
}

function flush(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!queue.length) return;
  const events = queue;
  queue = [];
  const { at: _at, ...visit } = currentVisit();
  const body = JSON.stringify({ ...visit, device: device(), events });
  // Рядок іде як text/plain — простий CORS-запит без preflight. Beacon доходить і після
  // переходу на іншу сторінку; fetch лише як запасний варіант.
  if (navigator.sendBeacon?.(endpoint, body)) return;
  fetch(endpoint, { method: "POST", body, keepalive: true, credentials: "omit" }).catch(() => {
    // Аналітика не повинна заважати сайту.
  });
}

export function track(name: SiteEvent, data: { section?: string; label?: string } = {}): void {
  if (!enabled()) return;
  queue.push({ name, path: location.pathname, ...data });
  if (queue.length >= MAX_BATCH) flush();
  else timer ??= setTimeout(flush, FLUSH_MS);
}

/** Секція, у якій лежить елемент, — для кнопок. */
function sectionOf(el: Element): string {
  const marked = el.closest("[data-cta-section]");
  if (marked) return marked.getAttribute("data-cta-section") ?? "";
  if (el.closest("header")) return "header";
  if (el.closest("footer")) return "footer";
  return el.closest("section[id]")?.id ?? "";
}

const inClosedModal = (el: Element): boolean => el.closest('[inert], [aria-hidden="true"]') !== null;

function watchSections(): void {
  const seen = new Set<Element>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting || seen.has(target)) continue;
        seen.add(target);
        observer.unobserve(target);
        track("section_view", { section: target.id });
      }
    },
    // Секцію «побачили», коли вона дійшла до середини екрана (працює і для дуже високих секцій)
    { rootMargin: "-50% 0px -50% 0px" },
  );
  document.querySelectorAll("main section[id]").forEach((s) => observer.observe(s));
}

function watchForms(): void {
  let viewed = false;
  const started = new Set<string>();
  const formView = (form: Element): void => {
    if (viewed || inClosedModal(form)) return;
    viewed = true;
    observer.disconnect();
    track("form_view", { label: form.getAttribute("data-form-id") ?? "" });
  };
  const observer = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && formView(e.target)),
    { threshold: 0.5 },
  );
  document.querySelectorAll(FORM_SELECTOR).forEach((f) => observer.observe(f));

  // Модалка відкривається без прокрутки, тож спостерігач про неї не дізнається
  document.addEventListener(MODAL_OPEN_EVENT, () => {
    const form = [...document.querySelectorAll(FORM_SELECTOR)].find(
      (f) => f.closest('[role="dialog"]') && !inClosedModal(f),
    );
    if (form) formView(form);
  });

  document.addEventListener("input", (e) => {
    const field = e.target;
    if (!(field instanceof Element) || field.closest('[aria-hidden="true"]')) return;
    const id = field.closest(FORM_SELECTOR)?.getAttribute("data-form-id");
    if (!id || started.has(id)) return;
    started.add(id);
    track("form_start", { label: id });
  });

  document.addEventListener(FORM_INVALID_EVENT, (e) => {
    for (const field of (e as CustomEvent<string[]>).detail) track("form_invalid", { label: field });
  });
}

function watchClicks(): void {
  document.addEventListener(
    "click",
    (e) => {
      const el = e.target instanceof Element ? e.target.closest('a, button, [role="button"], [data-cta]') : null;
      if (!el) return;
      const label = (el.getAttribute("data-cta") || el.getAttribute("aria-label") || el.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80);
      if (label) track("cta_click", { label, section: sectionOf(el) });
    },
    true,
  );
}

/** Запустити один раз на сторінці (Analytics.astro). */
export function startTracking(): void {
  if (!enabled()) return;
  track("pageview");
  watchSections();
  watchForms();
  watchClicks();
  addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}
