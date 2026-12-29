/**
 * Наш сервіс прийому — Worker `itcodecraft-events` (analytics/collector).
 * PUBLIC_ITCC_EVENTS_ENDPOINT закінчується на /e; решта шляхів поруч.
 * Під час розробки за замовчуванням — локальний сервіс (`npm run admin`).
 */
const eventsEndpoint =
  import.meta.env.PUBLIC_ITCC_EVENTS_ENDPOINT?.trim() ||
  (import.meta.env.DEV ? "http://localhost:5180/e" : "");

/** Порожній рядок — сервіс не налаштовано. */
export const serviceUrl = (path: "/reviews" | "/failed-form" | "/error"): string =>
  eventsEndpoint && eventsEndpoint.replace(/\/e\/?$/, path);
