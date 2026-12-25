---
paths:
  - "src/layouts/**"
  - "src/pages/**"
  - "public/robots.txt"
  - "astro.config.mjs"
---

# SEO і `<head>`

- `<head>` формується лише в layout: головна — `HomeLayout.astro`, лендинги — `BaseLandingLayout.astro` (через `<Page>Layout`). Не дублюй meta в секціях.
- Кожна індексована сторінка: унікальні `title` + `description` з JSON, `<link rel="canonical">` (абсолютний, зі слешем), OG/Twitter (`og:image` 1200×630), `lang="uk"`, `og:locale=uk_UA`, рівно **один H1**.
- JSON-LD: головна — `EducationalOrganization`, лендинги — `Course` з `provider`. FAQ-секції можна розмічати `FAQPage` лише якщо питання видимі на сторінці. Дані в JSON-LD мають збігатися з видимими.
- `site` в `astro.config.mjs` обов'язковий (`https://itcodecraft.tech`) — від нього будуються canonical і sitemap. Нова сторінка автоматично потрапляє в sitemap; службові сторінки виключай через `filter` у `sitemap()` і `noindex`.
- Шрифти: `preconnect` + `display=swap`; LCP-зображення першого екрана — без `loading="lazy"`, з `fetchpriority="high"`.
- Не видаляй `public/google93d93ae4ccf8711b.html` (верифікація Search Console) і `public/CNAME`.
- Зміна URL сторінки = втрата позицій: перейменування маршрутів тільки з погодженням.
