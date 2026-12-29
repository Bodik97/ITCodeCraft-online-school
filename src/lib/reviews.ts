/**
 * Відгуки клієнтів: форма /reviews/ → Worker `itcodecraft-events` (analytics/collector) → адмінка.
 * На сайт повертаються лише ті, які менеджер перевірив і опублікував (без телефону).
 * Без PUBLIC_ITCC_EVENTS_ENDPOINT показуються тільки відгуки з src/data/*.json.
 */
export type ReviewPage = "home" | "roblox" | "minecraft" | "scratch" | "fullstack";

export type PublishedReview = {
  id: number;
  name: string;
  role: string;
  course: string;
  rating: number;
  text: string;
};

export type ReviewInput = Omit<PublishedReview, "id"> & {
  phone: string;
  consent: boolean;
  /** Приховане поле-пастка для ботів */
  website: string;
};

const TIMEOUT_MS = 12000;
// Той самий сервіс, що приймає події: …/e → …/reviews
// Під час розробки за замовчуванням — локальний сервіс (`npm run admin`).
const eventsEndpoint =
  import.meta.env.PUBLIC_ITCC_EVENTS_ENDPOINT?.trim() ||
  (import.meta.env.DEV ? "http://localhost:5180/e" : "");
const endpoint = eventsEndpoint.replace(/\/e\/?$/, "/reviews");

export async function submitReview(review: ReviewInput): Promise<void> {
  if (!endpoint) throw new Error("PUBLIC_ITCC_EVENTS_ENDPOINT is not set");
  // Рядок іде як text/plain — простий CORS-запит без preflight
  const response = await fetch(endpoint, {
    method: "POST",
    body: JSON.stringify(review),
    credentials: "omit",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Review was not saved (HTTP ${response.status})`);
}

/** Помилка мережі сторінку не ламає: лишаються відгуки, які вже є в HTML. */
export async function fetchReviews(page: ReviewPage, limit: number): Promise<PublishedReview[]> {
  if (!endpoint) return [];
  try {
    const response = await fetch(`${endpoint}?page=${page}`, {
      credentials: "omit",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { items?: PublishedReview[] };
    return (data.items ?? []).slice(0, limit);
  } catch {
    return [];
  }
}
