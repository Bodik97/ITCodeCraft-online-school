import { bindings, defineConfig, triggers } from "cf/config";
import { EVENTS_DB } from "../database.ts";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

/**
 * Прийом подій із сайту. Окремий Worker, бо дашборд закритий Cloudflare Access,
 * а події й відгуки надсилають усі відвідувачі. Прочитати тут можна лише відгуки, які менеджер
 * уже опублікував, і без телефонів; усе інше — тільки запис.
 */
export default defineConfig({
	worker: {
		name: "itcodecraft-events",
		compatibilityDate: "2026-12-17",
		entrypoint,
		workersDev: true,
		previewUrls: false,
		// Щоночі видаляємо події, старші за 13 місяців
		triggers: [triggers.scheduled({ schedule: "17 2 * * *" })],
		observability: { enabled: true, logs: { enabled: true, invocationLogs: false } },
		env: {
			DB: bindings.d1(EVENTS_DB),
			LIMITER: bindings.rateLimit({ namespace: "4101", simple: { limit: 60, period: 60 } }),
			// Відгуки: до 5 надсилань на хвилину з однієї адреси
			REVIEWS_LIMITER: bindings.rateLimit({ namespace: "4102", simple: { limit: 5, period: 60 } }),
			// Збережені контакти з форм, що не надіслалися
			FORMS_LIMITER: bindings.rateLimit({ namespace: "4103", simple: { limit: 10, period: 60 } }),
			ALLOWED_ORIGINS: bindings.text("https://itcodecraft.tech,https://www.itcodecraft.tech"),
		},
	},
});
