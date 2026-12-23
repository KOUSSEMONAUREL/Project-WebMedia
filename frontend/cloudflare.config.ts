import { bindings, defineConfig } from "cf/config";

export default defineConfig({
    worker: {
        name: "webmedia-front",
        compatibilityDate: "2026-08-04",
        compatibilityFlags: [
            "nodejs_compat",
            "global_fetch_strictly_public",
        ],
        entrypoint: "@astrojs/cloudflare/entrypoints/server",
        observability: {
            logs: {
                enabled: true,
                invocationLogs: true,
            },
            traces: {
                enabled: true,
            },
        },
        env: {
            ENVIRONMENT: bindings.text("production"),
            SESSION: bindings.kv({
                id: "69c6c739f18d47d6ab836c70dbc2076a",
            }),
            BACKEND: bindings.worker({
                worker: "webmedia-backend",
            }),
            ASSETS: bindings.assets(),
        },
    },
});
