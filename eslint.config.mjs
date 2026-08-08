import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Agent-tool worktrees (isolation: "worktree") live under .claude/worktrees
    // as full nested checkouts, each with its own .next/node_modules. The
    // ".next/**" pattern above is root-anchored and does not reach into them,
    // so a lint run from the main repo was recursing into another agent's
    // build output and reporting its generated-code violations as if they
    // were ours. These are scratch copies of the whole repo, never meant to
    // be linted from the parent - ignore the entire directory outright.
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
