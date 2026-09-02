// Mints a short-lived Clerk sign-in ticket for one of the synthetic test
// identities, so an automated agent can drive SAT TOP as a real signed-in user
// of a given role WITHOUT a password and WITHOUT any authentication bypass.
//
// WHY THIS EXISTS. Every audit of this app has had the same hole in it: the
// public pages could be clicked through, and everything behind Clerk could
// only be reasoned about from source. That is exactly where the expensive bugs
// live - the practice engine, the mock exam, the admin panel. This closes it.
//
// WHAT IT IS NOT. It adds no route, no cookie, no impersonation endpoint and
// no weakening of authorization. It calls Clerk's own Backend API
// (POST /v1/sign_in_tokens), which is the supported way to start a session for
// a named user in automated testing. The ticket is one-time, expires in 60
// seconds by default, and is never written to disk or to git. The identities
// are synthetic +clerk_test@example.com fixtures that already exist in the
// DEVELOPMENT Clerk instance - no real student is ever impersonated, and this
// must never be pointed at a production instance.
//
// Usage:
//   node scripts/agent-session.mjs --list
//   node scripts/agent-session.mjs student
//   node scripts/agent-session.mjs developer --base http://localhost:3000
//
// Prints a URL. Open it in the browser and Clerk exchanges the ticket for a
// real session.

import fs from "node:fs";
import path from "node:path";

// Role -> synthetic Clerk identity. These are FIXTURES that already exist in
// the dev instance; the script never creates users. The email labels are
// historical and do not all match the role they now hold (the address saying
// "owner" carries the developer role, and the one saying "admin" carries
// owner) - the roles below are the authoritative mapping, verified against
// public.profiles.
const IDENTITIES = {
  developer: { userId: "user_3HctJADLgycviyveH4wVZ4Wz4mL", email: "sat-top-wave2-owner+clerk_test@example.com" },
  owner: { userId: "user_3HcuSpGEdRv3cVRqGYAw5HQQKPP", email: "sat-top-wave2-admin+clerk_test@example.com" },
  math_mentor: { userId: "user_3HcuSzypUYP2uv0RkuxzXOoIrz4", email: "sat-top-wave2-mathmentor+clerk_test@example.com" },
  english_mentor: { userId: "user_3HcuTNpktf6peqtoEatE8rRZ8Zz", email: "sat-top-wave2-englishmentor+clerk_test@example.com" },
  student: { userId: "user_3HcxJw2VyKkBuxcv1KjAapbGQQv", email: "sat-top-wave2-student+clerk_test@example.com" },
};

function readEnvLocal() {
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return {};
  const out = {};
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const args = process.argv.slice(2);
if (args.includes("--list")) {
  for (const [role, v] of Object.entries(IDENTITIES)) console.log(`${role.padEnd(15)} ${v.email}`);
  process.exit(0);
}

const role = args[0];
if (!role || !IDENTITIES[role]) {
  console.error(`Usage: node scripts/agent-session.mjs <${Object.keys(IDENTITIES).join("|")}> [--base URL]`);
  process.exit(1);
}

const baseIdx = args.indexOf("--base");
const base = baseIdx !== -1 ? args[baseIdx + 1] : "http://localhost:3000";

const env = { ...readEnvLocal(), ...process.env };
const SK = env.CLERK_SECRET_KEY;
if (!SK) {
  console.error("CLERK_SECRET_KEY is not set. Nothing was created.");
  process.exit(1);
}
// Refuse to touch a production instance. Sign-in tickets for arbitrary users
// are a testing tool; pointing them at live accounts is not.
if (!SK.startsWith("sk_test_")) {
  console.error("Refusing to run: CLERK_SECRET_KEY is not a test key. This harness is for the development instance only.");
  process.exit(1);
}

const res = await fetch("https://api.clerk.com/v1/sign_in_tokens", {
  method: "POST",
  headers: { Authorization: `Bearer ${SK}`, "Content-Type": "application/json" },
  body: JSON.stringify({ user_id: IDENTITIES[role].userId, expires_in_seconds: 60 }),
});
if (!res.ok) {
  console.error(`Clerk returned ${res.status}`);
  console.error((await res.text()).slice(0, 300));
  process.exit(1);
}
const { token } = await res.json();
console.log(`${base}/sign-in?__clerk_ticket=${token}`);
