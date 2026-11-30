import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  server: {
    watch: { ignored: ["**/.qa/**", "**/dist_release/**", "**/dist/**"] },
    port: 3000,
    strictPort: true,
    host: "0.0.0.0",
  },
  plugins: [react()],
  optimizeDeps: { entries: ["index.html"] },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom", "react-dom/client"],
          firebaseCore: ["firebase/app"],
          firebaseAuth: ["firebase/auth"],
          firebaseData: ["firebase/firestore"],
        },
      },
    },
  },
});
