import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "dronex-storefront",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-26",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DRONEX_GITHUB_TOKEN: bindings.secret(),
    },
  }),
});
