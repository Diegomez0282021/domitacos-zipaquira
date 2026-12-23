import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    watch: {
      ignored: [
        "**/supabase/**",
        "**/dist/**",
        "**/.opencode/**",
        "**/*.zip",
      ],
    },
  },
  test: {
    // Las skills instaladas en .opencode traen sus propias pruebas.
    exclude: ["**/node_modules/**", "**/dist/**", "**/.opencode/**"],
  },
});
