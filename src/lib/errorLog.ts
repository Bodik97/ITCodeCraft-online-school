/**
 * Журнал збоїв → адмінка, розділ «Помилки».
 * Контакти зберігаємо лише тоді, коли людина сама натиснула «Надіслати», а форма не дійшла.
 * Помилки JavaScript ідуть без персональних даних.
 */
import { serviceUrl } from "./service";

const MAX_ERRORS_PER_PAGE = 5;

function send(url: string, data: unknown): void {
  if (!url) return;
  // Рядок іде як text/plain — простий CORS-запит без preflight
  fetch(url, { method: "POST", body: JSON.stringify(data), keepalive: true, credentials: "omit" }).catch(() => {
    // Журнал не повинен заважати сайту.
  });
}

export type FailedForm = {
  form: "lead" | "review";
  name: string;
  phone: string;
  email?: string;
  course: string;
  /** Вік, пакет, запитання чи текст відгуку */
  details?: string;
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function logFailedForm(form: FailedForm, error: unknown): void {
  send(serviceUrl("/failed-form"), { ...form, path: location.pathname, reason: messageOf(error) });
}

/** Запустити один раз на сторінці (Analytics.astro). */
export function startErrorLog(): void {
  const seen = new Set<string>();
  const log = (message: string, source: string): void => {
    const key = `${message}|${source}`;
    if (!message || seen.has(key) || seen.size >= MAX_ERRORS_PER_PAGE) return;
    seen.add(key);
    send(serviceUrl("/error"), { path: location.pathname, message, source });
  };
  addEventListener("error", (e) => {
    // Лише код самого сайту: розширення браузера й сторонні скрипти ми не виправимо
    if (!e.filename?.startsWith(location.origin) || e.message.startsWith("ResizeObserver loop")) return;
    log(e.message, `${new URL(e.filename).pathname}:${e.lineno}:${e.colno}`);
  });
  addEventListener("unhandledrejection", (e) => {
    const stack = e.reason instanceof Error ? (e.reason.stack ?? "") : "";
    const at = stack.split("\n").find((line) => line.includes(location.origin));
    if (!at) return;
    log(messageOf(e.reason), at.slice(at.indexOf(location.origin) + location.origin.length).replace(/[?)].*$/, ""));
  });
}
