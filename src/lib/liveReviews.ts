import content from "@/data/review.json";
import { clipReview } from "./reviewClip";
import { fetchReviews, type PublishedReview, type ReviewPage } from "./reviews";

/** Список карток змінився — каруселі перераховують стрілки й крапки. */
export const CARDS_CHANGED_EVENT = "itcc:cards-changed";

const { ratingPrefix, ratingSuffix } = content.display;

/** Заповнює копію шаблону. Дані з мережі вставляються лише як текст. */
function fill(card: DocumentFragment, review: PublishedReview): void {
  const set = (slot: string, text: string) =>
    card.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`).forEach((el) => {
      if (text) el.textContent = text;
      else el.remove();
    });
  set("initial", review.name.charAt(0));
  set("name", review.name);
  set("role", review.role);
  set("course", review.course);
  set("text", review.text);

  const stars = card.querySelector<HTMLElement>('[data-slot="stars"]');
  if (stars) {
    stars.textContent = "★".repeat(review.rating) + "☆".repeat(5 - review.rating);
    stars.setAttribute("aria-label", `${ratingPrefix} ${review.rating} ${ratingSuffix}`);
  }

  // Шаблон із «…» (Full-Stack): довгий текст згортається так само, як у картках із JSON
  if (card.querySelector("[data-review-rest]")) {
    const { lead, tail, rest } = clipReview(review.text);
    set("lead", lead);
    set("tail", tail);
    set("rest", rest);
    if (rest) {
      // закривна лапка вже стоїть у згорнутій частині
      card.querySelector("[data-review-end]")?.remove();
      const id = `review-live-${review.id}`;
      card.querySelector("[data-review-rest]")?.setAttribute("id", id);
      card.querySelector("[data-review-more]")?.setAttribute("aria-controls", id);
    } else {
      card.querySelectorAll("[data-review-rest], [data-review-more]").forEach((el) => el.remove());
    }
  }
}

/**
 * Додає опубліковані відгуки на початок `[data-live-reviews="<сторінка>"]`.
 * Розмітка картки — `<template data-review-template>` у тій самій секції.
 */
export function initLiveReviews(onAdded?: (cards: HTMLElement[]) => void): void {
  document.querySelectorAll<HTMLElement>("[data-live-reviews]").forEach(async (list) => {
    const template = list
      .closest("section")
      ?.querySelector<HTMLTemplateElement>("template[data-review-template]");
    if (!template) return;
    const limit = Number(list.dataset.liveLimit) || 12;
    const reviews = await fetchReviews(list.dataset.liveReviews as ReviewPage, limit);
    if (!reviews.length) return;
    const cards = reviews.map((review) => {
      const card = document.importNode(template.content, true);
      fill(card, review);
      return card.firstElementChild as HTMLElement;
    });
    const atStart = list.scrollLeft <= 2;
    list.prepend(...cards);
    // Після вставки браузер лишає на місці стару першу картку — повертаємо карусель на початок.
    // Якщо її вже гортали, не рухаємо.
    if (atStart) list.scrollTo({ left: 0, behavior: "instant" });
    onAdded?.(cards);
    list.dispatchEvent(new Event(CARDS_CHANGED_EVENT));
  });
}
