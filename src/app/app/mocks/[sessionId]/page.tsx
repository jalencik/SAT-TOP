import { notFound } from "next/navigation";
import { getExamState } from "@/lib/mock-session";
import { isMockSessionNotFound } from "@/lib/mock-errors";
import { ExamScreen } from "@/components/mock/ExamScreen";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Mock exam") };
}

// The exam itself.
//
// getExamState reconciles before it returns, so simply loading this page is
// what closes a module whose time ran out while the student was away. Reopening
// the exam after a disconnect lands here and gets the true remaining time, the
// module they were actually on, and every answer they had already given.
//
// It also filters by the signed-in user's id, so a session id belonging to
// another student resolves to nothing and this 404s.
//
// ONLY THAT 404s. This used to be `catch { notFound(); }`, which turned every
// failure into "page not found" - a dropped connection, a slow database, a
// deploy landing mid-request. A student reads a 404 on their exam as "my mock
// has been deleted", on the one screen where they are most likely to panic,
// and the retry screen that would have fixed it in one tap never appeared.
// Now the not-found miss (MockSessionNotFoundError, matched by its code in
// src/lib/mock-errors.ts) is the only thing that 404s; anything else is
// rethrown to src/app/app/error.tsx, which says "your answers are safe" and
// offers Try again.

export default async function ExamSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;

  let state;
  try {
    state = await getExamState(sessionId);
  } catch (error) {
    if (isMockSessionNotFound(error)) notFound();
    throw error;
  }

  return <ExamScreen initialState={state} />;
}
