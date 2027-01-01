# Адмінка ITCodeCraft

Три розділи: **Аналітика** (`/`), **Відгуки** (`/reviews`) і **Помилки** (`/errors`).

Аналітика — приватна сторінка з цифрами сайту. Основа — **власний збір подій** (без Google): візити, джерела, шлях
до заявки, помилки у формі, секції, кнопки. Додатково — GA4 і Google Таблиця (історія, оплати, витрати). Окремий проєкт на Cloudflare Workers: на сайт (GitHub Pages) не впливає.

```
public/index.html   сторінка дашборда (без даних, без сторонніх скриптів)
public/reviews.*    сторінка перевірки відгуків; public/admin.css — спільні стилі
src/reviews.ts      список відгуків, публікація, відхилення, видалення
public/errors.*     сторінка «Помилки»; public/common.js — спільний код сторінок
src/logs.ts         збої форм, помилки JavaScript, журнал видалень
src/index.ts        API /api/summary: перевірка входу → GA4 + Sheets → лише підсумки
src/access.ts       перевірка токена Cloudflare Access
src/google.ts       сервісний акаунт Google, GA4 Data API, Sheets API (тільки читання)
src/data.ts         агрегація заявок (імена/телефони/email назовні не віддаються)
src/weekly.ts       «Підсумок тижня»: порівняння двох тижнів і запит до Claude
public/weekly.js    кнопка й показ підсумку
src/demo.ts         вигадані дані для локального перегляду
```

## Відгуки

```
форма /reviews/ → itcodecraft-events (POST /reviews) → D1, таблиця reviews → адмінка → сайт (GET /reviews?page=…)
```

1. Клієнт відкриває `https://itcodecraft.tech/reviews/` із футера сайту або за посиланням від менеджера (у пошуку сторінки немає).
2. Відгук потрапляє у вкладку «Нові». На сайті його ще не видно.
3. Менеджер телефонує за номером і перевіряє, чи це клієнт, обирає сторінки й натискає «Опублікувати» або «Відхилити».
4. Відгук з'являється на сайті протягом 5 хвилин, без нового викладання сайту. Його можна зняти або видалити назавжди.

- Телефон бачить лише адмінка; публічний `GET /reviews` віддає тільки опубліковане й без телефону.
- Відгуки зі старих блоків сайту лишаються в `src/data/*.json`; нові додаються перед ними.
- Відхилені видаляються через 90 днів. До 5 надсилань на хвилину з однієї адреси, приховане поле проти ботів.
- Зміни приймаються лише зі сторінки адмінки (перевірка `Origin`) і після входу через Access.

## Підсумок тижня

Кнопка на сторінці «Аналітика»: Claude пояснює, що змінилося за останні 7 повних днів проти попередніх 7 і що перевірити.

- Порівняння рахує код (`src/weekly.ts`), Claude отримує лише агрегати: без імен, телефонів і email.
- Запит платний (Claude API, модель `claude-opus-5-6`), тому йде лише за натисканням кнопки. Підсумок не зберігається.
- Потрібен секрет `ANTHROPIC_API_KEY`: локально в `.env` або `.dev.vars` (лише один із цих файлів), у продакшні — у Cloudflare
  **до** деплою. Без ключа решта адмінки працює; замість ключа можна поставити `-`.
- Поки власний збір триває менше 14 днів, підсумок попереджає, що порівняння неточне.

## Помилки

```
сайт (src/lib/errorLog.ts) → itcodecraft-events (POST /failed-form, POST /error) → D1 → адмінка
```

- **Форми, що не надіслалися** (`failed_forms`): контакти людини, яка натиснула «Надіслати», а заявка чи відгук не дійшли.
  Менеджер зв'язується й натискає «Опрацьовано». Якщо в людини зник інтернет, запис теж не дійде.
- **Помилки на сторінках** (`js_errors`): лише код самого сайту, без персональних даних; однакові групуються.
- **Журнал видалених відгуків** (`review_deletions`): хто й коли; даних автора в ньому немає.
- Збої форм і помилки видаляються через 90 днів, журнал видалень лишається.

## Власний збір подій

```
сайт (src/lib/track.ts) → Worker itcodecraft-events (collector/) → база D1 → дашборд (src/site.ts)
```

| Подія                      | Коли                                             |
| -------------------------- | ------------------------------------------------ |
| `pageview`                 | відкрито сторінку                                |
| `section_view`             | секція з `id` дійшла до середини екрана          |
| `cta_click`                | натиснуто кнопку чи посилання                    |
| `form_view` / `form_start` | форму побачили / почали заповнювати              |
| `form_invalid`             | поле не пройшло перевірку (лише назва поля)      |
| `lead` / `lead_failed`     | заявку збережено в таблиці / не вдалося зберегти |

- Персональних даних у подіях немає: ні імен, ні контактів, ні IP. Cookies не використовуються; випадковий номер
  візиту живе в `sessionStorage` вкладки. Браузери з Global Privacy Control не враховуються.
- Приймаються лише запити з itcodecraft.tech, до 60 на хвилину з однієї адреси; боти відсіюються.
- Події, старші за 13 місяців, видаляються щоночі.
- Джерело візиту — останнє не-пряме (`src/lib/attribution.ts`).

### Запуск (один раз, саме в такому порядку)

```bash
cd analytics
npx cf d1 create --name itcodecraft-events     # ID з відповіді → database.ts
npx cf d1 migrations apply <ID>                # створює таблицю
npx cf deploy                                  # оновлює дашборд
cd collector && npm install && npx cf deploy   # сервіс прийому
```

В акаунті діє правило Access «All Workers», тому сервіс прийому має окремий виняток: застосунок Access
`itcodecraft-events (public)` з політикою Bypass → Everyone. Без нього події не приймаються (відповідь 302).
Правило «All Workers» не вимикати: воно закриває дашборд.

Потім у GitHub: **Settings → Secrets and variables → Actions → Variables** →
`PUBLIC_ITCC_EVENTS_ENDPOINT` = адреса сервісу прийому з `/e` у кінці. Збір почнеться після викладання сайту.

### Локально

```bash
npx cf d1 migrations apply <ID> --local
npm run dev                          # дашборд
npm --prefix collector run dev       # прийом подій, http://localhost:5180/e
```

Або однією командою з кореня: `npm run admin` (адмінка й прийом). Форма `/reviews/` у `npm run dev` надсилає туди сама.
Щоб у локальну базу йшли й події аналітики: `PUBLIC_ITCC_EVENTS_ENDPOINT=http://localhost:5180/e npm run dev` у корені.

Тести прийому: `npm --prefix collector test`.

## Захист

- Вхід у дашборд — **Cloudflare Access**: сторінку бачать лише email-адреси зі списку.
- Сервер додатково перевіряє підпис токена Access (`ACCESS_TEAM_DOMAIN` + `ACCESS_AUD`).
  Без цих налаштувань у продакшні API **закритий** (503), а не відкритий.
- Ключ Google зберігається лише в секретах Cloudflare; у браузер потрапляють тільки агрегати.
- Сторінка: `noindex`, `no-store`, CSP без сторонніх доменів.

## Локально

```bash
cd analytics
npm install
npm run dev        # адресу покаже термінал; без ключів — демо-дані
npm run check      # формат, лінт, типи
npm test
```

Справжні дані локально: створи `analytics/.dev.vars` (у git не потрапляє) з тими самими змінними, що нижче.

## Розгортання — один раз

### 1. Google

1. [console.cloud.google.com](https://console.cloud.google.com) → новий проєкт → **APIs & Services → Enable APIs**:
   _Google Analytics Data API_ і _Google Sheets API_.
2. **IAM & Admin → Service Accounts → Create** (без ролей) → **Keys → Add key → JSON** — завантажиться файл.
3. GA4 → **Admin → Property access management → +** → email сервісного акаунта, роль **Viewer**.
   Там же, в **Property details**, — числовий **Property ID**.
4. Google Таблиця заявок → **Поділитися** → email сервісного акаунта, **Читач**.
   ID таблиці — частина адреси між `/d/` і `/edit`.

### 2. Таблиця

- Аркуш заявок — **«Заявки»** (або змінити `LEADS_SHEET` у `cloudflare.config.ts`). Потрібні колонки:
  дата (`Date`/`Дата`/`Timestamp`), `Course`, `Source`, `Medium`, `Campaign`, `LandingPage`
  (їх пише сайт — див. `docs/analytics-setup.md`), а також ручні **`Статус`** і **`Сума`**.
  Статуси: порожньо = нова, «Додзвонилися», «Пробний урок», «Оплата».
- Аркуш **«Витрати»**: `Дата`, `Source`, `Medium`, `Campaign`, `Сума` (щоденно або щотижня з кабінетів реклами).

### 3. Cloudflare

```bash
cf auth login                 # вхід у свій акаунт Cloudflare
cd analytics && cf deploy     # адреса буде на кшталт itcodecraft-analytics.<акаунт>.workers.dev
```

Захист входу: **Cloudflare dashboard → Workers & Pages → itcodecraft-analytics → Settings → Domains & Routes →
workers.dev → Enable Cloudflare Access**. Потім у **Zero Trust → Access → Applications** відкрий
створений застосунок: у політиці дозволь свої email (вхід одноразовим кодом на пошту) і скопіюй
**Application Audience (AUD) Tag**. Team domain — у **Zero Trust → Settings** (`<назва>.cloudflareaccess.com`).

Секрети: **Workers & Pages → itcodecraft-analytics → Settings → Variables and Secrets** →
`ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` (обов'язкові), `GA4_PROPERTY_ID`, `SHEET_ID`, `GOOGLE_SA_KEY`
(весь вміст JSON-файлу) — лише якщо потрібні дані Google, `ANTHROPIC_API_KEY` — для «Підсумку тижня».

Після цього JSON-файл ключа краще видалити з комп'ютера.
