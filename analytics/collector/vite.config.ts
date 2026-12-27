import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	// Локально дашборд і прийом подій працюють з однією базою
	plugins: [cloudflare({ persistState: { path: "../.cloudflare/state" } })],
	server: { port: 5180, strictPort: true },
});
