import { initFormFeedback } from "./formFeedback";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/** Стрілки гортають `.ac-slider` у межах своєї секції. */
function initSliders(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-ac-slide]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const slider = btn.closest("section")?.querySelector<HTMLElement>(".ac-slider");
      if (!slider) return;
      const dir = Number(btn.dataset.acSlide);
      slider.scrollBy({
        left: dir * slider.clientWidth * 0.8,
        behavior: reducedMotion.matches ? "auto" : "smooth",
      });
    });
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

/** Іскри за курсором — лише для миші й без «зменшити рух». */
function initSparks(): void {
  const root = document.querySelector<HTMLElement>("[data-ac-sparks]");
  if (!root || !window.matchMedia("(pointer: fine)").matches) return;
  const pool = Array.from({ length: 16 }, () => {
    const el = document.createElement("span");
    el.className = "ac-spark";
    return root.appendChild(el);
  });
  let index = 0;
  let last = 0;

  const spark = (x: number, y: number, dx: number, dy: number) => {
    index = (index + 1) % pool.length;
    const scale = 0.6 + Math.random() * 1.1;
    pool[index].animate(
      [
        { transform: `translate(${x}px,${y}px) scale(${scale})`, opacity: 1 },
        { transform: `translate(${x + dx}px,${y + dy}px) scale(0)`, opacity: 0 },
      ],
      { duration: 650 + Math.random() * 350, easing: "cubic-bezier(.2,.7,.3,1)" },
    );
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      const now = performance.now();
      if (reducedMotion.matches || now - last < 40) return;
      last = now;
      spark(e.clientX, e.clientY, (Math.random() - 0.5) * 40, 18 + Math.random() * 30);
    },
    { passive: true },
  );
  document.addEventListener("click", (e) => {
    if (reducedMotion.matches || e.detail === 0) return;
    for (let k = 0; k < 10; k++) {
      const angle = (Math.PI * 2 * k) / 10;
      const dist = 40 + Math.random() * 40;
      spark(e.clientX, e.clientY, Math.cos(angle) * dist, Math.sin(angle) * dist);
    }
  });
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
  initSparks();
}
