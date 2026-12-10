import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    "**/.next/**",
    "**/node_modules/**",
    "**/build/**",
    "**/dist/**",
    "next-env.d.ts",
    // Agent worktrees in .claude/worktrees/ hold full copies of the repo.
    ".claude/**",
  ]),
]);

export default eslintConfig;
