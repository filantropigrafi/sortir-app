import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import path from "node:path";
await mkdir(".qa", { recursive: true });
await build({
  entryPoints: ["tests/hook-entry.ts"],
  outfile: ".qa/hook-bundle.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  plugins: [
    {
      name: "mock-backend",
      setup(build) {
        build.onResolve({ filter: /services\/firebase$/ }, () => ({
          path: path.resolve("tests/mockFirebase.ts"),
        }));
      },
    },
  ],
});
await build({
  entryPoints: ["tests/service-entry.ts"],
  outfile: ".qa/service-bundle.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  define: {
    "import.meta.env": JSON.stringify({
      VITE_FIREBASE_API_KEY: "qa",
      VITE_FIREBASE_AUTH_DOMAIN: "qa",
      VITE_FIREBASE_PROJECT_ID: "qa",
      VITE_FIREBASE_APP_ID: "qa",
    }),
  },
  plugins: [
    {
      name: "fake-firestore",
      setup(build) {
        build.onResolve({ filter: /^firebase\/(firestore|auth|app)$/ }, () => ({
          path: path.resolve("tests/firestoreAdapter.ts"),
        }));
      },
    },
  ],
});

await build({
  entryPoints: ["tests/album-entry.ts"],
  outfile: ".qa/album-bundle.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
});
