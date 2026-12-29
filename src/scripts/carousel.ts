import { CARDS_CHANGED_EVENT } from "@/lib/liveReviews";

// Shared scroll-snap carousel: arrow buttons + mouse drag-to-scroll.
// Touch keeps native swipe. Used by every `[data-scroller]` on the page
// (Courses, Reviews, …) so the wiring lives in one place.

function initCarousel(scroller: HTMLElement): void {
  if (scroller.dataset.carouselReady === "true") return;
  scroller.dataset.carouselReady = "true";

  // Find the closest section/container to look for controls
  const wrap = scroller.closest("section") || scroller.parentElement;

  const step = (): number => {
    const card = scroller.querySelector<HTMLElement>(":scope > *");
    if (!card) return scroller.clientWidth * 0.8;
    const gap = Number.parseFloat(getComputedStyle(scroller).columnGap) || 0;
    return card.offsetWidth + gap;
  };

  const prevBtn = wrap?.querySelector<HTMLButtonElement>("[data-scroll-prev]");
  const nextBtn = wrap?.querySelector<HTMLButtonElement>("[data-scroll-next]");

  const updateArrowState = () => {
    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    const atStart = scroller.scrollLeft <= 2;
    const atEnd = scroller.scrollLeft >= maxScroll - 2;

    if (prevBtn) {
      prevBtn.disabled = atStart;
      prevBtn.setAttribute("aria-disabled", String(atStart));
    }
    if (nextBtn) {
      nextBtn.disabled = atEnd || maxScroll <= 0;
      nextBtn.setAttribute("aria-disabled", String(atEnd || maxScroll <= 0));
    }
  };

  const pagination = wrap?.querySelector("[data-scroll-pagination]");
  let bullets: HTMLElement[] = [];

  if (pagination) {
    let cards = scroller.querySelectorAll(":scope > *");

    // Read border colors from cards to match bullet colors
    const getCardColorClass = (card: Element) => {
      if (card.classList.contains("border-neon-lime")) return "color-lime";
      if (card.classList.contains("border-neon-magenta")) return "color-magenta";
      if (card.classList.contains("border-neon-cyan")) return "color-cyan";
      return "color-cyan"; // fallback
    };

    // Create bullet for each card (again when published reviews are added)
    const buildBullets = () => {
      cards = scroller.querySelectorAll(":scope > *");
      pagination.replaceChildren();
      bullets = [];
      cards.forEach((card, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `scroll-bullet ${getCardColorClass(card)}`;
        btn.setAttribute("aria-label", `Слайд ${i + 1} з ${cards.length}`);
        btn.addEventListener("click", () => {
          scroller.scrollTo({
            left: (cards[i] as HTMLElement).offsetLeft - scroller.offsetLeft,
            behavior: "smooth",
          });
        });
        pagination.appendChild(btn);
        bullets.push(btn);
      });
    };

    const updateBullets = () => {
      if (!bullets.length) return;
      // Картки прилипають початком (scroll-snap start), тож активна — та, чий початок найближчий
      // до лівого краю видимої області. У кінці прокрутки — завжди остання (інакше крайні крапки
      // ніколи не ставали активними).
      const maxScroll = scroller.scrollWidth - scroller.clientWidth;
      const padStart = Number.parseFloat(getComputedStyle(scroller).scrollPaddingLeft) || 0;
      const viewStart = scroller.scrollLeft + padStart;
      let activeIndex = 0;
      if (maxScroll > 0 && scroller.scrollLeft >= maxScroll - 2) {
        activeIndex = cards.length - 1;
      } else {
        let minDistance = Infinity;
        cards.forEach((card, i) => {
          const cardStart = (card as HTMLElement).offsetLeft - scroller.offsetLeft;
          const distance = Math.abs(cardStart - viewStart);
          if (distance < minDistance) {
            minDistance = distance;
            activeIndex = i;
          }
        });
      }

      bullets.forEach((btn, i) => {
        const active = i === activeIndex;
        btn.classList.toggle("is-active", active);
        if (active) btn.setAttribute("aria-current", "true");
        else btn.removeAttribute("aria-current");
      });
    };

    scroller.addEventListener("scroll", updateBullets, { passive: true });
    window.addEventListener("resize", updateBullets, { passive: true });
    scroller.addEventListener(CARDS_CHANGED_EVENT, () => {
      buildBullets();
      updateBullets();
    });
    buildBullets();
    updateBullets();
  }

  nextBtn?.addEventListener("click", () => {
    if (nextBtn.disabled) return;
    scroller.scrollBy({ left: step(), behavior: "smooth" });
  });
  prevBtn?.addEventListener("click", () => {
    if (prevBtn.disabled) return;
    scroller.scrollBy({ left: -step(), behavior: "smooth" });
  });

  scroller.addEventListener("scroll", updateArrowState, { passive: true });
  scroller.addEventListener(CARDS_CHANGED_EVENT, updateArrowState);
  window.addEventListener("resize", updateArrowState, { passive: true });
  // Layout may settle after fonts/images — refresh once more on next frame
  requestAnimationFrame(updateArrowState);
  updateArrowState();

  // Mouse drag-to-scroll (touch devices keep the native swipe).
  let down = false;
  let startX = 0;
  let startLeft = 0;
  let moved = false;

  scroller.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse") return;
    down = true;
    moved = false;
    startX = e.clientX;
    startLeft = scroller.scrollLeft;
    scroller.classList.add("is-grabbing");
  });
  scroller.addEventListener("pointermove", (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 4) moved = true;
    scroller.scrollLeft = startLeft - dx;
  });
  const endDrag = () => {
    down = false;
    scroller.classList.remove("is-grabbing");
  };
  scroller.addEventListener("pointerup", endDrag);
  scroller.addEventListener("pointerleave", endDrag);
  // Swallow the click that ends a drag so cards aren't accidentally activated.
  scroller.addEventListener(
    "click",
    (e) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
}

export function initCarousels(): void {
  document
    .querySelectorAll<HTMLElement>("[data-scroller]")
    .forEach(initCarousel);
}
