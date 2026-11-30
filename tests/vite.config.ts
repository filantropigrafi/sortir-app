import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
export default defineConfig({
  plugins: [
    {
      name: "isolated-qa-services",
      enforce: "pre",
      resolveId(source, importer) {
        if (importer?.includes("/src/") && /services\/firebase$/.test(source))
          return path.resolve("tests/mockFirebase.ts");
        if (importer?.includes("/src/") && /utils\/imageLoader$/.test(source))
          return path.resolve("tests/mockImages.ts");
      },
    },
    react(),
  ],
  optimizeDeps: { entries: ["tests/ui.html"] },
  server: {
    watch: { ignored: ["**/.qa/**", "**/dist_release/**", "**/dist/**"] },
    port: 3010,
    host: "127.0.0.1",
  },
});
