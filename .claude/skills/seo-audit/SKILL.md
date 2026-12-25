---
name: seo-audit
description: SEO-спеціаліст ITCodeCraft — технічний і контентний SEO-аудит усіх сторінок (головна, /roblox, /minecraft, /scratch, /frontend): title/description, canonical, H1 і ієрархія заголовків, OG/Twitter, JSON-LD (EducationalOrganization, Course, FAQPage), sitemap/robots, alt, внутрішня перелінковка, Core Web Vitals, семантика ключових запитів українською. Використовуй для «SEO-аудит», «перевір meta», «чому не індексується», «оптимізуй під пошук», «ключові слова для курсу», перед релізом нової сторінки.
---

# SEO ITCodeCraft

Сайт статичний (Astro → `dist/`), домен `https://itcodecraft.tech`, мова `uk`, ринок — Україна. Правила — `.claude/rules/seo.md`.
`<head>` будується в `src/layouts/HomeLayout.astro` і `src/layouts/BaseLandingLayout.astro` (+ `<Page>Layout.astro` з JSON-LD), тексти meta — `src/data/<page>.json › meta`.

## 1. Технічна перевірка (автоматично)
```bash
npm run build
node .claude/skills/seo-audit/scripts/seo-check.mjs --out <scratchpad>/seo
```
Скрипт проходить усі `dist/**/index.html` і sitemap/robots: довжини title (30–60) і description (110–160), canonical = `https://itcodecraft.tech/<route>/`, `noindex`, `lang`, рівно 1 H1, пропуски рівнів заголовків, OG/Twitter, валідність JSON-LD, `alt` і розміри `<img>`, биті внутрішні посилання, дублі title/description, відповідність sitemap ↔ сторінки. Код виходу 1 при P1.

## 2. Ручна перевірка (те, що скрипт не бачить)
- **Інтент і ключі** для кожної сторінки (українською, як шукають батьки):
  - `/` — «онлайн школа програмування для дітей», «програмування для дітей онлайн», «IT-курси для дітей/підлітків».
  - `/roblox` — «курс Roblox Studio для дітей», «програмування Lua для дітей»; `/minecraft` — «Minecraft програмування для дітей»; `/scratch` — «Scratch для дітей 7–10»; `/frontend` — «веброзробка для підлітків», «HTML CSS JavaScript курс для дітей».
  - Ключ у title (на початку), H1 (природно), description, першому абзаці, одному-двох H2 і alt головної картинки. Без переспаму.
- **Title vs H1**: title — для пошуку (ключ + бренд `| ITCodeCraft`), H1 — для людини (вигода); не обов'язково однакові.
- **JSON-LD**: дані збігаються з видимими (назва курсу, вік, FAQ-питання). Лендинги — `Course` з `provider`; Roblox зараз має `EducationalOrganization` — краще `Course`. FAQ-блоки — `FAQPage`. Перевір у Rich Results Test, якщо доступна мережа.
- **Перелінковка**: головна → кожен лендинг (картки курсів), лендинг → головна (лого/футер). Анкори описові («Курс Roblox для дітей»), не «детальніше».
- **Core Web Vitals** (локально через Lighthouse / Playwright performance або скіл `cloudflare:web-perf`): LCP-елемент першого екрана (картинка без `lazy`, з `fetchpriority="high"`; відео-фон не має блокувати LCP), CLS (розміри картинок, шрифти `display=swap`), INP (важкі острівці React гідрувати `client:visible/idle`). Шрифти Google — `preconnect` уже є.
- **Індексація**: `public/robots.txt` дозволяє все, Sitemap вказано; зайвий `public/assets/roblox/robots.txt` нічого не робить (robots читається тільки з кореня). `public/google*.html` — верифікація Search Console, не видаляти.
- **OG-картинки**: 1200×630, на кожному лендингу своя (зараз частина використовує загальну `/assets/OGP/fb.png`).

## 3. Правила
- Не змінюй URL сторінок і не видаляй сторінки без погодження (втрата позицій); якщо треба — 301 неможливий на GitHub Pages, тож лише meta refresh + canonical, і це крайній випадок.
- Тексти meta пиши разом з `copywriter`-правилами: без вигаданих фактів, «безоплатний», лапки «».
- Зміни meta — лише в JSON, структурні зміни `<head>` — в layout, ніколи в секціях.

## Формат відповіді
```
[P1|P2|P3] <route> · <що> → <правка: файл › ключ / рядок, нове значення>
```
Розділи: «Технічні помилки» (вивід скрипта), «Контент і ключі» (таблиця route → ключ → title/description/H1 зараз → пропозиція з довжиною), «Швидкість», «Що зробити поза кодом» (Search Console, GBP, зовнішні посилання).
