import { existsSync } from "node:fs";

// The keys a script needs, from .env.local where there is one, and from .env on
// a machine that has only that. A value that is already set stays as it is, so
// .env.local wins when both exist.
export function loadEnv(): void {
  const files = [".env.local", ".env"].filter((file) => existsSync(file));
  if (files.length === 0) {
    throw new Error("There is no .env.local here, so this script has no keys. See .env.example.");
  }
  for (const file of files) process.loadEnvFile(file);
}
