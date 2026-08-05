#!/usr/bin/env bash
# Auto-runs CLAUDE.md's validation loop (typecheck, lint, build) whenever
# Claude finishes a turn and the working tree has uncommitted changes.
#
# Deliberately excludes `npm run verify-bank` - that check hits live
# Supabase/network and is intentionally conditional per CLAUDE.md ("When the
# change touches the database, ALSO run npm run verify-bank"), not something
# to fire on every turn.
#
# Commit right after a clean run (CLAUDE.md Part 7) so this doesn't re-run
# against the same already-verified state on the next turn.
set -u

REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$REPO_ROOT" || exit 0

# Nothing uncommitted -> nothing to validate.
if [ -z "$(git status --porcelain 2>/dev/null)" ]; then
  exit 0
fi

OUTPUT=$(npm run typecheck 2>&1 && npm run lint 2>&1 && npm run build 2>&1)
STATUS=$?

if [ $STATUS -eq 0 ]; then
  exit 0
fi

TRUNCATED=$(printf '%s' "$OUTPUT" | tail -c 4000)
REASON=$(printf 'Validation loop failed (typecheck/lint/build) on uncommitted changes. Fix before finishing - do not report this as done. Real output:\n\n%s' "$TRUNCATED")

node -e '
const reason = process.argv[1];
process.stdout.write(JSON.stringify({ decision: "block", reason }));
' "$REASON"
