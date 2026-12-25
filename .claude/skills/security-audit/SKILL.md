---
name: security-audit
description: Спеціаліст з безпеки сайту ITCodeCraft — аудит і захист статичного Astro-сайту на GitHub Pages: секрети в репозиторії й клієнтському бандлі (токен Telegram-бота, PUBLIC_* змінні), захист форм заявок від спаму й зловживань (honeypot, rate limit в Apps Script, валідація на сервері), XSS (set:html, innerHTML, dangerouslySetInnerHTML), CSP і referrer через meta, сторонні скрипти (GTM, шрифти, YouTube, ipapi), вразливі й зайві залежності, захист персональних даних дітей і батьків, безпека CI/деплою. Використовуй для «перевір безпеку», «захист сайту», «security-аудит», «чи не витікають ключі», «спам у формах», «оновити залежності», перед релізом і після змін у формах/аналітиці/CI.
---

# Безпека сайту ITCodeCraft

Модель загроз для цього сайту (статика, без бекенду й авторизації):
1. **Витік секретів** → спам/фішинг у Telegram-чат менеджерів, підробні ліди. Головний ризик: `PUBLIC_TELEGRAM_BOT_TOKEN` вшивається в JS (`src/lib/reportError.ts` шле в `api.telegram.org` прямо з браузера).
2. **Зловживання формами й ендпоінтами** (`PUBLIC_GOOGLE_SCRIPT_URL`, `PUBLIC_ITCC_TRACK_ENDPOINT` — публічні Apps Script Web App «Anyone») → сміття в Google Sheet, флуд у Telegram, витрата квот.
3. **XSS / підміна контенту** через небезпечні вставки HTML або скомпрометовані сторонні скрипти.
4. **Ланцюг постачання**: вразливі npm-пакети, GitHub Actions, домен/DNS (`public/CNAME`).
5. **Персональні дані** (ім'я, телефон, email батьків, вік дитини) — передаються третім сторонам (Google, Telegram, ipapi.co з `src/store/useUserInfoStore.ts`), мають бути мінімальні й задекларовані.

Правила — `.claude/rules/security.md`.

## 1. Автоматична перевірка
```bash
npm run build      # бажано з тими самими env, що в CI, інакше секрети в бандлі не видно
node .claude/skills/security-audit/scripts/security-check.mjs --out <scratchpad>/security   # --no-audit — без npm audit
```
Скрипт перевіряє: секрети у відстежуваних файлах і в `dist/` (Telegram/Google/GitHub/AWS-ключі, приватні ключі; значення маскуються), прямі виклики Telegram Bot API з бандла, `PUBLIC_*TOKEN|SECRET|KEY`, `dangerouslySetInnerHTML` / `set:html` / `innerHTML` / `eval`, `target=_blank` без `noopener`, `http://`-ресурси, сторонні скрипти без SRI, відсутність CSP і referrer-meta, службові файли в `dist/`, source maps, honeypot і блокування кнопки у формах, `npm audit --omit=dev`, невикористані залежності, а також виводить список зовнішніх доменів.
Код виходу 1 при P1. **Ніколи не виводь значення секретів у відповідь** — лише маску й місце.

## 2. Ручна перевірка
- **Git-історія**: чи не комітили `.env` або токен раніше — `git log --all -p -S "api.telegram.org/bot" -- . ':!node_modules'` і `git log --all --diff-filter=A --name-only | grep -i env`. Якщо так — токен **ротувати** (BotFather → /revoke), очищення історії не допомагає, коли репо вже публічне.
- **Apps Script** (`scripts/*.gs` і задеплоєні версії): валідація полів на сервері (довжини, формат телефону), відкидання запитів із заповненим honeypot, rate limit (CacheService) і для лідів, не тільки для трекінгу; токени — лише в Script properties; відповідь не віддає внутрішніх даних.
- **Форми**: honeypot є в `components/main/form/Form.tsx`, але **немає** в Roblox-формах; мінімальний час заповнення; блокування повторного сабміту; клієнтська валідація zod — не захист, лише UX.
- **Сторонні сервіси**: GTM (хто має доступ до контейнера = хто може вставити будь-який JS на сайт), Google Fonts, YouTube (`youtube-nocookie.com` — добре), `ipapi.co` (`src/store/useUserInfoStore.ts` визначає країну за IP для поля телефону — IP користувача йде третій стороні; оцінити, чи потрібно, бо `initialCountry` і так `ua`).
- **CSP**: GitHub Pages не дозволяє HTTP-заголовки → `<meta http-equiv="Content-Security-Policy">` у `HomeLayout.astro` і `BaseLandingLayout.astro`. Мінімальна стартова політика для сайту з GTM (уточнити за списком доменів зі скрипта; спершу перевірити, що нічого не ламається в консолі):
  `default-src 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://www.googleadservices.com https://googleads.g.doubleclick.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://script.google.com https://script.googleusercontent.com https://api.telegram.org https://*.google-analytics.com https://ipapi.co; frame-src https://www.youtube-nocookie.com https://www.googletagmanager.com; base-uri 'self'; form-action 'self'; object-src 'none'`
  (`frame-ancestors` у meta не працює.) `'unsafe-inline'` потрібен через `is:inline`-скрипти Astro й GTM; прибирати — окремий проєкт (хеші).
- **Залежності**: оновлення `astro`, `zod`, `postcss`, `astro-icon` у межах мажорної версії (`npm audit fix` без `--force`), потім `npm run check && npm run build` + `qa-engineer`. Мажорні оновлення — окремою гілкою. Видаляти невикористані пакети (`@astrojs/vercel`, `sweetalert2*`, `swiper`, `gsap`, `js-cookie` — перевірити grep'ом перед видаленням).
- **CI/деплой** (`.github/workflows/deploy.yml`): actions закріплені на мажорних тегах (бажано SHA), мінімальні `permissions` (вже так), `npm ci` замість `npm install` для відтворюваності, секрети лише через `secrets.*`; на GitHub увімкнути 2FA, branch protection для `main`, Dependabot alerts, «Enforce HTTPS» у Pages, перевірити DNS-записи домену (захист від takeover).
- **Приватність**: політика конфіденційності й згода на обробку даних біля форми (діти — чутлива аудиторія; GDPR / Закон України «Про захист персональних даних»); у Telegram і логах — мінімум даних; не збирати те, що не потрібно (чи потрібен email?).

## 3. Рекомендоване виправлення головного ризику
Прибрати прямий виклик Telegram з клієнта: `reportLeadSuccess` / `reportError` надсилати на той самий Apps Script (`PUBLIC_GOOGLE_SCRIPT_URL` або `PUBLIC_ITCC_TRACK_ENDPOINT`), а вже він шле в Telegram з токеном зі Script properties; після деплою — ротувати старий токен і видалити `PUBLIC_TELEGRAM_*` з `.env.example`, `deploy.yml`, `env.d.ts`. Це зміна інфраструктури — **погодь із користувачем** перед реалізацією.

## 4. Правила роботи
- Не роби дій, що змінюють зовнішні системи (ротація токенів, налаштування GitHub, деплой Apps Script), — лише рекомендуй і чекай підтвердження.
- Не відправляй тестові запити на бойові ендпоінти форм/Telegram.
- Не встановлюй сканери й пакети без згоди.

## Формат відповіді
```
[P1|P2|P3] <область> · <загроза> — <де: файл:рядок / сервіс> → <виправлення> (зусилля: S/M/L)
```
Розділи: «Критичне (зробити зараз)», «Посилення», «Поза кодом (GitHub, Apps Script, Telegram, GTM)», «Що перевірено / не перевірено». P1 — експлуатується вже зараз (публічний секрет, XSS); P2 — реальний ризик без складних умов; P3 — гігієна.
