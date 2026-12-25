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
        slider.scrollBy({
          left: Number(btn.dataset.acSlide) * slider.clientWidth * 0.8,
          behavior: reducedMotion.matches ? "auto" : "smooth",
        });
      });
    });
    slider.addEventListener("scroll", schedule, { passive: true });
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

export function initAcademy(): void {
  initFormFeedback({
    form: "[data-ac-form]",
    success: "[data-ac-success]",
    error: "[data-ac-error]",
    scrollToId: "signup",
  });
  initSliders();
  initStickyCta();
}
