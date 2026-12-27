import { bindings, defineConfig, triggers } from "cf/config";
import { EVENTS_DB } from "../database.ts";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

/**
 * Прийом подій із сайту. Окремий Worker, бо дашборд закритий Cloudflare Access,
 * а події надсилають усі відвідувачі. Тут можна лише записати подію — читати нічого не можна.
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
			ALLOWED_ORIGINS: bindings.text("https://itcodecraft.tech,https://www.itcodecraft.tech"),
		},
	},
});
