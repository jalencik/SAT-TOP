import { cookies } from "next/headers";

const COOKIE_NAME = "sat_uid";

// TODO(auth): swap for Clerk's auth()/userId once Phase 2's auth merges.
// src/proxy.ts guarantees this cookie exists for every /vocabulary
// request, so this should never actually throw in practice.
export async function getCurrentUserId(): Promise<string> {
  const store = await cookies();
  const uid = store.get(COOKIE_NAME)?.value;
  if (!uid) {
    throw new Error(
      "Missing sat_uid cookie - src/proxy.ts should have set this. " +
        "Check the proxy's matcher covers this route."
    );
  }
  return uid;
}
