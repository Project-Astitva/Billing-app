import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Compile JSX (the PDF template) for tests; Next.js does this itself in the app.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Database tests (*.db.test.ts) only run when TEST_DATABASE_URL points to a throwaway local DB.
    globalSetup: ["./test/db-global-setup.ts"],
    setupFiles: ["./test/db-setup.ts"],
    // DB tests share one database, so run test files one after another.
    fileParallelism: false,
  },
});
