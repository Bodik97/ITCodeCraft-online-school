import { bindings, defineConfig } from "cf/config";
import { EVENTS_DB } from "./database.ts";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

/**
 * Приватна адмінка ITCodeCraft: аналітика й перевірка відгуків.
 * Усі ідентифікатори й ключі — секрети (репозиторій публічний):
 *   ACCESS_TEAM_DOMAIN  напр. itcodecraft.cloudflareaccess.com
 *   ACCESS_AUD          Application Audience (AUD) Tag застосунку Access
 *   GOOGLE_SA_KEY       JSON-ключ сервісного акаунта Google (весь файл)
 *   GA4_PROPERTY_ID     числовий ID ресурсу GA4
 *   SHEET_ID            ID Google Таблиці заявок (з її адреси)
 *   ANTHROPIC_API_KEY   ключ Claude API для «Підсумку тижня»
 */
export default defineConfig({
	worker: {
		name: "itcodecraft-analytics",
		compatibilityDate: "2026-12-17",
		entrypoint,
		// Лише одна адреса, і її закриває Cloudflare Access; адреси попереднього перегляду вимкнені
		workersDev: true,
		previewUrls: false,
		assets: {
			// Сторінка (public/) даних не містить; дані — лише через /api з перевіркою Access
			runWorkerFirst: ["/api/*"],
			notFoundHandling: "404-page",
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			// Події й нові відгуки пише Worker itcodecraft-events (папка collector/);
			// тут події лише читаються, а відгуки ще й публікуються, відхиляються та видаляються
			DB: bindings.d1(EVENTS_DB),
			LEADS_SHEET: bindings.text("Заявки"),
			SPEND_SHEET: bindings.text("Витрати"),
			ACCESS_TEAM_DOMAIN: bindings.secret(),
			ACCESS_AUD: bindings.secret(),
			GOOGLE_SA_KEY: bindings.secret(),
			GA4_PROPERTY_ID: bindings.secret(),
			SHEET_ID: bindings.secret(),
			ANTHROPIC_API_KEY: bindings.secret(),
		},
	},
});
