# ITCodeCraft — сайт онлайн-школи програмування для дітей 7–17

Статичний маркетинговий сайт: **головна** (`/`) + **лендинги курсів** (`/roblox`, `/minecraft`, `/scratch`, `/fullstack` — колишній `/frontend`, звідти редирект).
Єдина бізнес-ціль кожної сторінки — **заявка на безоплатний пробний урок** (форма → Google Sheet + Telegram, конверсія → GTM/GA4/Google Ads).
Аудиторія: батьки (вирішують і платять) + діти/підлітки (хочуть). Мова сайту — українська.

## Команди
```bash
npm run dev       # http://localhost:4321 — не запускай другий, якщо вже працює
npm run build     # статична збірка в dist/
npm run preview   # перегляд dist/
npm run check     # astro check (типи) — обов'язково перед комітом
```
Менеджер пакетів — **npm** (є `package-lock.json`; `bun.lock` — історичний, не оновлюй його).
Тестового фреймворку немає: перевірка — `npm run check`, `npm run build` і браузерні скіли (див. нижче).

## Стек
Astro 5 (static) · React 19 лише для острівців (форми, каруселі Roblox) · Tailwind CSS 4 (`@tailwindcss/vite`, конфіг у CSS через `@theme`) ·
react-hook-form + zod 4 · intl-tel-input/libphonenumber-js · zustand · astro-icon (`src/icons/*.svg`, iconify lucide/logos) · @astrojs/sitemap.
Деплой: GitHub Actions → **GitHub Pages** (`.github/workflows/deploy.yml`, push у `main`), домен `itcodecraft.tech` (`public/CNAME`).
`@astrojs/vercel` у залежностях не використовується.

## Карта коду
| Що | Де |
|---|---|
| Маршрути (лише збірка секцій) | `src/pages/*.astro` (`*.astro.bak` — мертві копії, не редагуй) |
| Оболонки `<head>`/SEO/скрипти | `src/layouts/HomeLayout.astro`; лендинги — `{Roblox,Minecraft,Scratch,Frontend}Layout.astro` поверх `BaseLandingLayout.astro` |
| Секції головної | `src/sections/home/*` (порядок — у `src/pages/index.astro`) |
| Секції лендингів | `src/sections/{roblox,minecraft,scratch,frontend}/*`; спільні шаблони — `src/sections/landing/*` (тема через `getLandingTheme`) |
| Спільний футер лендингів | `src/sections/main/Footer.astro` |
| Компоненти | `src/components/shared/*` (Analytics, LeadModal, MessengerFab, MobileStickyCta…), `main/` (форма й модалки головної), `roblox/` |
| Контент (усі тексти, meta) | `src/data/{main,roblox,minecraft,scratch,frontend}.json` |
| Стилі | `src/styles/global.css` (Tailwind + базові токени), `home/home.css` (тема головної, `body.home-site`, префікс `h-`), `{roblox,minecraft,scratch,frontend}/theme.css` (префікси `rb-`/`mc-`/`sc-`/`fe-`) |
| Форми/ліди | `src/lib/formSubmit.ts`, `formEvents.ts`, `reportError.ts`, `zod-validations.ts`, `components/*/form/schema.ts` |
| Відгуки з адмінки | форма `src/pages/reviews.astro` + `components/review/`, показ — `src/lib/{reviews,liveReviews}.ts`; сервер і адмінка — `analytics/` (README там) |
| Збої → адмінка «Помилки» | `src/lib/errorLog.ts` (форми, що не надіслалися, і помилки JS), `src/lib/service.ts` (адреса сервісу) |
| Аналітика | `components/shared/Analytics.astro`, `GoogleAdsConversion.astro`, `ItccTrack.astro`; чекліст — `docs/analytics-setup.md` |
| Утиліти | `src/lib/*` (dialogFocus, scrollLock, assets, landing/*) |
| Картинки | `public/assets/**` (статичні, webp), `src/assets/**` (через `astro:assets`) |

`docs/STRUCTURE.md` частково застарів (згадує `MainLayout`, `sections/main` для головної) — орієнтуйся на таблицю вище.

## Правила, які діють завжди
1. **Тексти — в JSON**, не в розмітці. Нові рядки додавай у `src/data/<page>.json`; захардкоджене в `.astro` — переносити, коли торкаєшся.
2. **Теми ізольовані.** Головна живе під `body.home-site` з токенами `--h-*`; кожен лендинг — під своїм body-класом і префіксом. Не протікай стилями між сторінками, не змінюй глобальні `@theme`-токени заради однієї сторінки.
3. **Гендерно-нейтральний дизайн і тексти** (вимога замовника): палітра без переваги рожевого/блакитного; «дитина», «учні», не «син/хлопчик».
4. **Факти не вигадуємо.** Цифри (500+ учнів, 4.9), гарантії — лише з наявних даних, нові — з позначкою `[потрібне підтвердження]`. Правки нового курсу Web Developer («Академія веброзробки») вносяться в canvas-артефакт https://claude.ai/artifact/Srcjq2rovbx4Kd5EdtXGiq, а не в репо.
5. **Ніколи не відправляй реальні заявки** під час тестів — тільки через скрипт `page-functional-test` (він перехоплює POST) або з невалідними даними.
6. **Секрети.** `.env` не комітимо. `PUBLIC_*` потрапляють у клієнтський бандл (зокрема `PUBLIC_TELEGRAM_BOT_TOKEN`) — не додавай нових секретів із префіксом `PUBLIC_`.
7. **Доступність — не опція:** WCAG AA контраст, видимий `:focus-visible`, `prefers-reduced-motion`, цілі дотику ≥ 44px на мобільних, 1 H1 на сторінку.
8. Звіти, скріншоти, тимчасові файли — у scratchpad, не в репозиторій.
9. Коміти — Conventional Commits з областю (`feat(home): …`, `fix(roblox-form): …`), робота у гілках, не в `main` (push у `main` = продакшн-деплой).

Детальні правила за областями — у `.claude/rules/` (підвантажуються автоматично для відповідних файлів).

## Скіли команди (`.claude/skills/`)
| Роль | Скіл | Коли |
|---|---|---|
| Розробник | `developer` | нова секція/лендинг, правки компонентів, форм, скриптів; чекліст перед комітом |
| Дизайнер | `designer` | новий блок або редизайн, дизайн-система, токени, адаптив, анімації |
| UI-QA | `ui-ux-audit` | скріншоти 320–1920, переповнення, контраст, цілі дотику |
| QA | `qa-engineer` | регресія всіх сторінок, тест-план, перевірка релізу (оркеструє `page-functional-test`, `ui-ux-audit`, `accessibility-audit`, `seo-audit`, `security-audit`) |
| QA (функціонал) | `page-functional-test` | автотест головної в браузері: меню, модалка, форма, каруселі |
| SEO | `seo-audit` | meta, canonical, H1, JSON-LD, sitemap, Core Web Vitals, семантика ключів |
| Доступність | `accessibility-audit` | WCAG 2.2 AA: клавіатура, фокус, модалки, форми, ARIA, reflow, reduced-motion, VoiceOver |
| Безпека | `security-audit` | секрети в бандлі, спам у формах, XSS, CSP, сторонні скрипти, залежності, CI, персональні дані |
| Маркетолог | `marketer` | конверсія/CRO, воронка, аналітика, гіпотези A/B |
| Копірайтер | `copywriter` | тексти, CTA, мікрокопі, FAQ |

Типовий цикл зміни: `designer`/`marketer` → `developer` → `copywriter` → `qa-engineer` (+ `seo-audit`, якщо зачеплено meta/контент/структуру; `accessibility-audit` — форми/модалки/меню/анімації; `security-audit` — форми, аналітика, залежності, CI).
