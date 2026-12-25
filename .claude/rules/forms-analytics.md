---
paths:
  - "src/components/**/form/**"
  - "src/components/**/modal/**"
  - "src/components/shared/LeadModal.astro"
  - "src/components/shared/Analytics*.astro"
  - "src/components/shared/GoogleAdsConversion.astro"
  - "src/components/shared/ItccTrack.astro"
  - "src/lib/form*.ts"
  - "src/lib/reportError.ts"
  - "src/lib/zod-validations.ts"
  - "scripts/*.gs"
  - ".github/workflows/**"
---

# Форми, ліди, аналітика

- Ланцюжок заявки: форма (react-hook-form + zod) → `buildGoogleSheetLeadPayload` → `submitLeadToGoogleSheet` (`PUBLIC_GOOGLE_SCRIPT_URL`) → `reportLeadSuccess`/`reportError` (Telegram) → `dispatchFormSuccess/Error` → модалка успіху/помилки + `dataLayer.push({event:'lead', …})` → Google Ads conversion.
- **Порядок колонок Google Sheet = поля `GoogleSheetLeadPayload`.** Нове поле додавай у кінець і узгоджуй із таблицею/Apps Script.
- Валідація: спільні правила — `src/lib/zod-validations.ts`, телефон — libphonenumber-js. Повідомлення помилок — українською, людяно, з JSON сторінки.
- Події dataLayer (не перейменовувати без оновлення GTM, див. `docs/analytics-setup.md`): `cta_click`, `lead`, `registration_modal_open`, init `page_group`. `page_group` = `main|roblox|minecraft|scratch|frontend`.
- Google Ads conversion стріляє **на успішну заявку**, не на клік. `send_to` — з `PUBLIC_GOOGLE_ADS_SEND_TO_<PAGE>`; нова сторінка = нова змінна в `.env.example` і `deploy.yml`.
- Аналітика вантажиться лише коли задано `PUBLIC_GTM_ID`. Не додавай окремих gtag/пікселів у секції — все через GTM.
- Нова env-змінна → `.env.example` (з коментарем) + `deploy.yml` (secrets) + `src/env.d.ts`.
- Тестування форм — тільки з перехопленням мережі (`page-functional-test`) або невалідними даними. Реальну заявку не відправляти.
- Кнопка сабміту блокується під час відправки (захист від дублів), форма має стан помилки мережі.
