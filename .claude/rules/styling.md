---
paths:
  - "src/styles/**/*.css"
  - "src/sections/**/*.astro"
  - "src/components/**/*.astro"
  - "src/components/**/*.tsx"
---

# Стилі та дизайн-система

- Tailwind 4: конфіг у CSS (`@theme` у `src/styles/global.css`), `tailwind.config.*` немає і не створюй.
- **Ізоляція тем:** головна — `body.home-site` + токени `--h-*` і класи `h-*` у `src/styles/home/home.css`; лендинги — `src/styles/<page>/theme.css` з префіксами `rb-` / `mc-` / `sc-` / `fe-`. Новий клас — з префіксом своєї сторінки.
- Кольори, радіуси, тіні — **тільки через токени** (`var(--h-accent)`, `var(--h-radius)`, `var(--h-shadow-soft)`). Довільні hex у класах (`bg-[#…]`) — лише якщо значення вже є токеном лендингу й інакше не можна; нове значення спочатку додай як токен.
- Головна: палітра фіолетово-індигова (`--h-accent #6457f0`) + рівноправні акценти amber/green/coral/teal (`.h-tone-*`). Шрифт Nunito. Без темної теми й перемикача.
- Перевикористовуй «цеглинки»: `.h-wrap`, `.h-card`, `.h-tile`, `.h-btn` + `.h-btn-primary/.h-btn-ghost`, `.h-chip`, `.h-eyebrow`, `.h-reveal`. Не роби ще одну кнопку з нуля.
- Mobile-first; ключові брейкпоінти перевіряй: 320, 390, 768, 1024×768, 1440. Горизонтального скролу бути не може (крім `[data-scroller]`).
- Анімації: лише `transform`/`opacity`; поважай `prefers-reduced-motion: reduce` (вимикати або робити миттєвими). GSAP — тільки якщо CSS не впорається.
- Контраст тексту ≥ 4.5:1 (великий ≥ 3:1). `--h-faint` — мінімально допустимий сірий на білому.
- Фокус: не прибирай `outline` без заміни; `:focus-visible` має бути видимий на всіх фонах.
- Картинки: `width`/`height` або `aspect-ratio` (без CLS), `loading="lazy"` нижче першого екрана, `alt` змістовний (декоративні — `alt=""`).
