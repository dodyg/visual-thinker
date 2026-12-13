import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "visual-thinker-share",
		compatibilityDate: "2026-08-22",
		compatibilityFlags: [
			"nodejs_compat",
		],
		entrypoint: "src/index.ts",
		observability: {
			enabled: true,
		},
		env: {
			PUBLIC_BASE_URL: bindings.text("https://visual-thinker-share.dodyg.workers.dev"),
			MAIL_FROM: bindings.text("Visual Thinker <noreply@visual-thinker.dabd.xyz>"),
			ALLOWED_EMAIL_DOMAINS: bindings.text(""),
			MAX_UPLOAD_BYTES: bindings.text("10485760"),
			MAX_ACTIVE_SHARES: bindings.text("50"),
			MAX_SHARES_PER_DAY: bindings.text("20"),
			KV: bindings.kv({
				id: "9c241f2fab484d2c9a5986b586fb7b7c",
			}),
			BUCKET: bindings.r2({
				name: "visual-thinker-shares",
			}),
			EMAIL: bindings.sendEmail({
				allowedSenderAddresses: ["noreply@visual-thinker.dabd.xyz"],
			}),
			RL_AUTH: bindings.rateLimit({
				namespace: "1001",
				simple: {
					limit: 10,
					period: 60,
				},
			}),
			RL_API: bindings.rateLimit({
				namespace: "1002",
				simple: {
					limit: 60,
					period: 60,
				},
			}),
			RL_VIEW: bindings.rateLimit({
				namespace: "1003",
				simple: {
					limit: 120,
					period: 60,
				},
			}),
		},
	},
});
