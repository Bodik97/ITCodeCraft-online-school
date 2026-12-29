# Налаштування аналітики — чекліст

Уніфікація трекінгу під **один site-wide GTM-контейнер** → одна GA4-property
(`G-00YT0R9QFP`), розподіл по сторінках через `content_group` / `page_group`.
Google Ads conversion — per page через `PUBLIC_GOOGLE_ADS_SEND_TO_*` (зараз заданий лише Roblox).

Код уже готовий (гілка `analytics/unified-gtm`) і gated на env `PUBLIC_GTM_ID` —
поки ID не заданий і теги в GTM не зібрані, сайт без трекінгу. **Не мерджити в
`main` до готовності кабінету.**

dataLayer-події, які вже шле сайт (їх підхоплює GTM):

| Подія | Параметри | Звідки |
|---|---|---|
| `cta_click` | `cta_text`, `cta_location`, `cta_href`, `page_group` | усі кнопки/посилання |
| `lead` | `course`, `form_id`, `conversionId` | Form.tsx (успішна заявка) |
| `registration_modal_open` | `cta_source`, `course` | Modal.astro |
| `page_group` (init push) | `main` / `minecraft` / `scratch` / `frontend` / `review` | Analytics.astro |

### Джерело заявки в Google Таблиці

`src/lib/attribution.ts` на кожній сторінці (через `Analytics.astro`) запам'ятовує в `localStorage`
джерело візиту, а `buildGoogleSheetLeadPayload` додає його до заявки. Модель — **last non-direct**:
прямий захід не перетирає рекламне джерело; перший дотик зберігається окремо (90 днів).

Нові поля payload — **у кінці**, після всіх старих (`Course … SiteURL`, `question`):

| Поле | Що це |
|---|---|
| `Source` / `Medium` / `Campaign` / `Term` / `Content` | останнє не-пряме джерело: UTM, або `google/cpc` за `gclid`, `facebook/paid_social` за `fbclid`, або реферер (`google/organic`, `instagram/social`, `<домен>/referral`) |
| `Gclid` / `Fbclid` | click id Google Ads / Meta (для офлайн-конверсій) |
| `Referrer` | домен зовнішнього сайту, з якого прийшли |
| `LandingPage` | сторінка входу цього візиту (напр. `/` при заявці на `/fullstack`) |
| `FirstSource` / `FirstMedium` / `FirstCampaign` | найперший візит; `(direct)/(none)` — прямий |

**Apps Script таблиці заявок треба оновити** (його немає в репо): додати 12 колонок у кінець аркуша
і записувати ці поля. Якщо скрипт пише за назвами полів — достатньо додати заголовки; якщо фіксованим
списком у `appendRow([...])` — дописати їх у кінець списку:

```js
const ATTR = ["Source","Medium","Campaign","Term","Content","Gclid","Fbclid","Referrer","LandingPage","FirstSource","FirstMedium","FirstCampaign"];
// ...у doPost, після наявних полів:
row.push(...ATTR.map((k) => data[k] || ""));
```

Персональних даних тут немає; у `dataLayer` ці поля не передаються.

### Обраний пакет занять (`/fullstack`)

Кнопки в блоці «Пакети занять» відкривають модалку (`sections/academy/PackageModal.astro`). Її заявка має
`FormID` = `frontend-package` і поле `Package` (напр. `16 уроків — 10 600 грн`) — у кінці payload.
**Apps Script таблиці заявок** (його немає в репо): після `sheet.appendRow(row);` додати `writePackage(sheet, data);`
і функцію нижче. Колонку вона шукає за назвою, а якщо її немає — створює після останньої зайнятої:

```js
function writePackage(sheet, data) {
  var value = safe(data.Package);
  if (!value) return;
  try {
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var col = headers.indexOf("Package") + 1;
    if (!col) {
      col = lastCol + 1;
      if (col > sheet.getMaxColumns()) sheet.insertColumnAfter(lastCol);
      sheet.getRange(1, col).setValue("Package").setFontWeight("bold");
    }
    sheet.getRange(sheet.getLastRow(), col).setValue(value);
  } catch (err) {
    console.error(err); // заявка вже записана — не повертаємо помилку на сайт
  }
}
```

### Власний збір подій (дашборд)

`src/lib/track.ts` надсилає знеособлені події в Cloudflare (`PUBLIC_ITCC_EVENTS_ENDPOINT`; порожньо = вимкнено).
Перелік подій, захист і запуск — `analytics/README.md`.

### Telegram (поведінкові події)

`window.itccTrack(event, label)` → `PUBLIC_ITCC_TRACK_ENDPOINT` (Apps Script) → Telegram.
Шаблон скрипта: `scripts/itcc-track-telegram.example.gs`.

| Подія | Коли |
|---|---|
| `registration_modal_open` | відкриття модалки реєстрації (main + landing) |
| `form_submit_lead` / `form_submit_question` | сабміт форми (до відповіді сервера) |

Успішні/неуспішні заявки також йдуть окремо через `reportLeadSuccess` / `reportError`
(`PUBLIC_TELEGRAM_*`) — зручніші повідомлення з полями ліда.

---

## 🔓 Крок 1 — Створити GTM-контейнер (розблоковує код)
- [ ] tagmanager.google.com → Create Account
- [ ] Account: `ITCodeCraft`, Country: Ukraine
- [ ] Container: `itcodecraft.tech`, target **Web**
- [ ] Скопіювати `GTM-XXXXXXX`
- [ ] **Дати ID розробнику** → впише `PUBLIC_GTM_ID` у `.env`

## ⚙️ Крок 2 — GTM (теги / тригери / змінні)
- [ ] **2.1** Data Layer Variable `dlv - page_group` (Variable Name: `page_group`)
- [ ] **2.2** GA4 Configuration (Google Tag), Measurement ID `G-00YT0R9QFP`,
      параметр `content_group` = `{{dlv - page_group}}`, trigger **Initialization – All Pages**
- [ ] **2.3** Custom Event trigger `lead` → GA4 Event tag `generate_lead`
- [ ] **2.4** Custom Event trigger `registration_modal_open` → GA4 Event tag `registration_modal_open`
- [ ] **2.5** Custom Event trigger `cta_click` → GA4 Event tag `cta_click`
      (параметри `cta_text`, `cta_location`, `cta_href` через однойменні DLV)
- [ ] **2.6** Conversion Linker tag → trigger **All Pages** (без нього Google Ads недораховує конверсії)
- [ ] **2.6** Google Ads Conversion Tracking tag → Conversion ID `18135456615`,
      Label `SYizCPutn70cEOe21MdD`, trigger **`evt - lead`** (успішна заявка, не клік)

## 📊 Крок 3 — GA4
- [ ] Custom dimension: Name `page_group`, Scope **Event**, Parameter `content_group`
- [ ] Позначити `generate_lead` як **Key event / Conversion**

## 💰 Крок 4 — Google Ads ✅ дані отримано
- Conversion action: «Заявка з сайту» → `AW-18135456615` / Label `SYizCPutn70cEOe21MdD`
- [ ] Перевірити лінк акаунта `AW-18135456615` ↔ GA4 `G-00YT0R9QFP`

## ✅ Крок 5 — Тест і публікація
- [ ] GTM **Preview**: клік по кнопці (`cta_click`), відкриття форми (`registration_modal_open`), заявка (`lead`)
- [ ] GA4 **DebugView**: події приходять, `content_group` = правильна сторінка
- [ ] GTM **Submit / Publish**

## 🚀 Крок 6 — Реліз
- [ ] Повідомити розробника → мердж `analytics/unified-gtm` → `main` (авто-деплой)
