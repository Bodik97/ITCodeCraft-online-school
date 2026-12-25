---
paths:
  - "src/sections/**"
  - "src/components/**"
  - "src/layouts/**"
  - "src/lib/dialogFocus.ts"
  - "src/lib/scrollLock.ts"
  - "src/scripts/**"
---

# Доступність (WCAG 2.2 AA)

- Семантика спершу: `<button>` для дій, `<a href>` для переходів, `<details>/<summary>` для акордеонів, `<nav>`/`<main>`/`<header>`/`<footer>`; ніяких клікабельних `div`.
- Один `<h1>` на сторінку, заголовки без пропусків рівнів; eyebrow-підписи — не заголовки.
- Кожен інтерактивний елемент має доступну назву; іконкові кнопки — `aria-label` (текст з JSON), SVG усередині — `aria-hidden="true"`.
- Видимий `:focus-visible` на всіх фонах; порядок фокуса = візуальний; без `tabindex > 0`. Фокус не ховається під липкою шапкою/CTA/FAB (`scroll-margin`/`scroll-mt-*`).
- Модалки й меню: `role="dialog" aria-modal="true" aria-labelledby`, `trapFocus`, Escape закриває, фокус повертається на тригер, закритий стан — `aria-hidden="true"` + `inert`; `aria-expanded` на кнопках-перемикачах.
- Форми: видимий `<label>` (placeholder — не label), `autocomplete` (`name`, `tel`, `email`), помилки — текстом біля поля через `aria-describedby` + `aria-invalid`, статус відправки — у `aria-live`/модалці з фокусом.
- Контраст: текст ≥ 4.5:1, великий текст і UI-межі ≥ 3:1; колір — не єдиний носій сенсу.
- Цілі дотику ≥ 24×24 px (на мобільних прагнути 44×44).
- Рух: при `prefers-reduced-motion: reduce` анімації вимкнені/миттєві, reveal-контент видно одразу; без автопрокрутки каруселей; декоративне відео — `muted`, `aria-hidden`, без звуку.
- Зображення: змістовний `alt` (роботи учнів, відгуки), декоративні — `alt=""`; без тексту в картинках.
- Reflow: контент читається на 320px і при зумі 200% без горизонтального скролу.
- Після змін у формах, модалках, меню, анімаціях — прогін скілу `accessibility-audit`.
