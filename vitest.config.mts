import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": import.meta.dirname,
      // The real package throws outside a React Server Components bundle.
      "server-only": path.join(import.meta.dirname, "shared/lib/test/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    // Agent worktrees in .claude/worktrees/ hold full copies of the repo.
    exclude: [...configDefaults.exclude, ".claude/**"],
  },
});
