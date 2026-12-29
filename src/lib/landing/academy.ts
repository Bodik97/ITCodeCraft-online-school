import { CARDS_CHANGED_EVENT, initLiveReviews } from "@/lib/liveReviews";
import { initFormFeedback } from "./formFeedback";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/**
 * Стрілки гортають `.ac-slider` у межах своєї секції.
 * На краях стрілка неактивна: aria-disabled (не disabled — щоб фокус клавіатури не губився).
 */
function initSliders(): void {
  document.querySelectorAll<HTMLElement>(".ac-slider").forEach((slider) => {
    const buttons = Array.from(
      slider.closest("section")?.querySelectorAll<HTMLButtonElement>("[data-ac-slide]") ?? [],
    );
    if (!buttons.length) return;

    const update = () => {
      const max = slider.scrollWidth - slider.clientWidth;
      // усі картки вмістилися — стрілки не потрібні
      buttons[0].parentElement?.classList.toggle("is-idle", max <= 2);
      const atStart = slider.scrollLeft <= 2;
      const atEnd = slider.scrollLeft >= max - 2;
      buttons.forEach((btn) => {
        const off = Number(btn.dataset.acSlide) < 0 ? atStart : atEnd;
        btn.setAttribute("aria-disabled", String(off));
      });
    };

    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.getAttribute("aria-disabled") === "true") return;
        // рівно один «екран» карток: бічні відступи слайдера дорівнюють проміжку
        const gap = parseFloat(getComputedStyle(slider).columnGap) || 0;
        slider.scrollBy({
          left: Number(btn.dataset.acSlide) * (slider.clientWidth - gap),
          behavior: reducedMotion.matches ? "auto" : "smooth",
        });
      });
    });
    slider.addEventListener("scroll", schedule, { passive: true });
    slider.addEventListener(CARDS_CHANGED_EVENT, schedule);
    new ResizeObserver(schedule).observe(slider);
    update();
  });
}

/** Липка кнопка ховається, коли форма вже на екрані. */
function initStickyCta(): void {
  const bar = document.querySelector<HTMLElement>("[data-ac-sticky]");
  const form = document.getElementById("signup");
  if (!bar || !form) return;
  new IntersectionObserver(
    ([entry]) => {
      bar.toggleAttribute("inert", entry.isIntersecting);
      bar.classList.toggle("is-hidden", entry.isIntersecting);
    },
    { threshold: 0.25 },
  ).observe(form);
}

/** Відгуки: «…» відкриває повний текст, «Згорнути» ховає його назад. */
function initReviews(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>("[data-review]").forEach((review) => {
    const more = review.querySelector<HTMLButtonElement>("[data-review-more]");
    const less = review.querySelector<HTMLButtonElement>("[data-review-less]");
    const rest = review.querySelector<HTMLElement>("[data-review-rest]");
    if (!more || !less || !rest) return;
    const toggle = (open: boolean) => {
      rest.hidden = !open;
      more.hidden = open;
      more.setAttribute("aria-expanded", String(open));
      (open ? less : more).focus({ preventScroll: true });
    };
    more.addEventListener("click", () => toggle(true));
    less.addEventListener("click", () => toggle(false));
  });
}

export function initAcademy(): void {
  const signupForm = document.querySelector<HTMLElement>("[data-ac-form]");
  initFormFeedback({
    form: "[data-ac-form]",
    success: "[data-ac-success]",
    error: "[data-ac-error]",
    scrollToId: "signup",
    formId: signupForm?.dataset.acForm,
  });
  initSliders();
  initReviews();
  initLiveReviews((cards) => cards.forEach((card) => initReviews(card)));
  initStickyCta();
}
