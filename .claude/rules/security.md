---
paths:
  - "src/lib/**"
  - "src/components/**/form/**"
  - "src/components/shared/**"
  - "src/layouts/**"
  - "scripts/**"
  - ".github/**"
  - ".env.example"
  - "package.json"
  - "astro.config.mjs"
---

# Безпека

- **Жодних нових секретів у `PUBLIC_*`** — усе з цим префіксом потрапляє в бандл. Токени/ключі живуть лише в Apps Script (Script properties) або GitHub Secrets для серверних кроків CI. Відомий борг: `PUBLIC_TELEGRAM_BOT_TOKEN` (див. скіл `security-audit`).
- `.env`, `settings.local.json`, ключі — ніколи в git. Значення секретів не виводь у чат, логи, коміти.
- HTML вставляй лише через Astro-екранування (`{value}`). `set:html` / `dangerouslySetInnerHTML` / `innerHTML` — тільки для статичного контенту з `src/data/*.json` або `JSON.stringify` для JSON-LD; ніколи для даних з URL, форм чи мережі. Для тексту в DOM — `textContent`.
- Зовнішні посилання з `target="_blank"` — завжди `rel="noopener noreferrer"`.
- Нові сторонні скрипти/iframe/домени — лише через GTM або з погодженням, з оновленням CSP у layout; YouTube — `youtube-nocookie.com`.
- Кожна форма: honeypot-поле (як у `components/main/form/Form.tsx`), блокування кнопки під час відправки, обмеження довжин у zod-схемі.
- Персональні дані лідів не логувати в `console`, не класти в URL/`dataLayer` (в аналітику — лише `course`, `form_id`).
- Нові залежності — тільки за потреби, перевірені (популярність, підтримка), з `npm audit` після встановлення. Невикористані — видаляти.
- CI: мінімальні `permissions`, секрети через `secrets.*`, не друкувати env у логах.
