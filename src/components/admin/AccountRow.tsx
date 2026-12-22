"use client";

import { useEffect, useState, useTransition } from "react";
import { setAccountRole, updateAccountDetails, type AdminAccount } from "@/lib/admin";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/roles";

function shortDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// WHAT EACH LEVEL ACTUALLY DOES, read off the server-side guards rather than
// guessed from what the label sounds like. The dropdown used to offer five
// words with no explanation attached to any of them, which made "Owner" and
// "Developer" look like a matter of seniority rather than of reach.
//
// Sources, so this stays honest if the guards move:
//   developer      - setAccountRole is requireRole(["developer"]) in admin.ts;
//                    it is the only guard in the codebase narrowed to one role.
//   owner          - isAdminLevel() in roles.ts; requireAdmin() in
//                    require-admin.ts covers the landing page. Same reach as
//                    Developer everywhere except role assignment.
//   math/english   - requireStaffAdmin() lets them at accounts, bug reports,
//     mentor         mocks and client errors; STAFF_ROLES in support.ts and
//                    community.ts lets them at messages and the community
//                    room; requireCourseAccess (courses-admin.ts) and
//                    requireSectionAccess (past-papers-admin.ts) narrow
//                    courses and past papers to their own subject.
//   student        - isStaffRole() is false, so /app/admin 404s for them.
//
// Nothing here claims a power that is not enforced somewhere above. Where the
// reach is complicated (mocks are staff-wide and NOT subject-scoped, for
// instance) the line says less rather than describing it wrongly.
const ROLE_POWERS: Record<Role, string> = {
  developer:
    "Can do everything in the admin panel, and is the only account that can change anyone's access level.",
  owner: "Can do everything in the admin panel except change anyone's access level.",
  math_mentor:
    "Can see every student's account, reply to messages, handle bug reports and the community room, and edit Math courses and Math past-paper questions. Cannot change access levels or the landing page.",
  english_mentor:
    "Can see every student's account, reply to messages, handle bug reports and the community room, and edit English courses and Reading past-paper questions. Cannot change access levels or the landing page.",
  student: "Practices on the site like everyone else. Cannot open the admin panel at all.",
};

// canEditRole is passed down from the Accounts page rather than re-derived
// here, because the real gate is setAccountRole re-checking the caller's
// role server-side (src/lib/admin.ts) - this only decides whether to render
// a control that would fail anyway for anyone who isn't the Developer.
export function AccountRow({ account, canEditRole }: { account: AdminAccount; canEditRole: boolean }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.name ?? "");
  const [examDate, setExamDate] = useState(account.examDate ?? "");
  const [error, setError] = useState<string | null>(null);
  // THE DROPDOWN NO LONGER COMMITS ANYTHING.
  //
  // It used to be `onChange={(e) => handleRoleChange(...)}`, where
  // handleRoleChange awaited setAccountRole - so the change WAS the tap. On a
  // phone a native <select> is a scrolling wheel: a thumb sliding down the
  // accounts list over an open one moves the highlighted option and fires
  // change. That is one accidental gesture between a student and Owner, with
  // no confirmation before it, no confirmation after it, and no undo - while
  // every other irreversible control in this panel (ConfirmDelete in
  // PastPaperEditor, MockCard's confirmingDelete) asks twice.
  //
  // Three states now: the dropdown stages `pendingRole`, "Change access" arms
  // `confirmingRole`, and only the confirm button inside the armed panel
  // reaches the server. The authorization is untouched - setAccountRole still
  // re-checks requireRole(["developer"]) itself, and would refuse anyone else
  // no matter what this file rendered.
  const [pendingRole, setPendingRole] = useState<Role>(account.role);
  const [confirmingRole, setConfirmingRole] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // The success line has to outlive the tap that caused it. Eight seconds is
  // long enough to read a sentence on a phone after looking up from the
  // button, and short enough that it does not become permanent furniture.
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  const who = account.name?.trim() || account.email;
  // "Make Aziz a Owner?" and "a English Mentor" is how the first draft read.
  // Two of the five labels start with a vowel sound, so the article cannot be
  // hard-coded into the sentence.
  const article = /^[AEIOU]/.test(ROLE_LABELS[pendingRole]) ? "an" : "a";
  const confirmSentence = `Make ${who} ${article} ${ROLE_LABELS[pendingRole]}?`;

  function handleSave() {
    setError(null);
    startTransition(async () => {
      // The refusal arrives as a VALUE now. Next strips a thrown server-action
      // message in production, so a mentor editing a mentor used to be shown
      // "An error occurred in the Server Components render" where the server
      // had said "Mentors can only edit student accounts." The catch stays for
      // a genuine transport failure, which is the only thing that can still
      // throw here.
      try {
        const result = await updateAccountDetails(account.id, { name, examDate: examDate || null });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setEditing(false);
      } catch {
        setError("Could not save. Check your connection and try again.");
      }
    });
  }

  function commitRoleChange() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setAccountRole(account.id, pendingRole);
        if (!result.ok) {
          // The staged value is deliberately left alone: the panel stays open
          // showing what was refused, so "You can't revoke your own developer
          // access." is read next to the change it refers to.
          setError(result.message);
          return;
        }
        setConfirmingRole(false);
        setNotice(`${who} is now ${article} ${ROLE_LABELS[pendingRole]}.`);
      } catch {
        setError("Could not change access. Check your connection and try again.");
      }
    });
  }

  return (
    <div className="rounded-card border border-divider bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {editing ? (
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Student name"
              placeholder="Student name"
              className="min-h-11 w-full max-w-xs rounded-control border border-input-border bg-canvas px-3 text-sm text-text"
            />
          ) : (
            <p className="truncate font-medium text-text">{account.name ?? "Unnamed student"}</p>
          )}
          <p className="truncate text-sm text-text-2">{account.email}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {canEditRole ? (
            <select
              value={pendingRole}
              onChange={(e) => {
                // Staged only. Nothing is sent until the panel below is armed
                // and its confirm button is pressed.
                setPendingRole(e.target.value as Role);
                setConfirmingRole(false);
                setError(null);
                setNotice(null);
              }}
              disabled={pending}
              aria-label={`Access level for ${who}`}
              className="min-h-11 rounded-control border border-input-border bg-canvas px-2 text-xs text-text disabled:opacity-50"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          ) : (
            <span
              className={`rounded-chip border px-2 py-0.5 text-xs ${
                account.role === "developer" || account.role === "owner"
                  ? "border-yellow text-yellow"
                  : "border-divider text-text-3"
              }`}
            >
              {ROLE_LABELS[account.role]}
            </span>
          )}
          <button
            type="button"
            onClick={() => (editing ? handleSave() : setEditing(true))}
            disabled={pending}
            className="min-h-11 rounded-control border border-divider px-3 text-xs text-text-2 transition-colors hover:text-text disabled:opacity-50"
          >
            {editing ? (pending ? "Saving…" : "Save") : "Edit"}
          </button>
          {editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setName(account.name ?? "");
                setExamDate(account.examDate ?? "");
              }}
              className="min-h-11 rounded-control px-2 text-xs text-text-3 transition-colors hover:text-text"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* A full-width band under the row, not another control squeezed into the
          header's shrink-0 group - at 375px that group already holds the
          dropdown and Edit, and AppShellClient CLIPS overflow rather than
          scrolling it, so anything added beside them would push its own cancel
          button off the screen edge. */}
      {canEditRole && pendingRole !== account.role && (
        <section
          aria-label={`Access level change for ${who}`}
          className="mt-3 rounded-card border border-blue/40 bg-canvas p-3"
        >
          {confirmingRole ? (
            <>
              {/* break-words because `who` falls back to the raw email address
                  when a Google account arrived with no display name, and an
                  address is one unbreakable token. Measured at 375px: without
                  it the sentence runs straight past the panel edge, where the
                  app shell's overflow-hidden CLIPS it rather than scrolling -
                  so the end of the question the owner is being asked is simply
                  not on the screen. */}
              <p className="text-sm break-words text-text">{confirmSentence}</p>
              <p className="mt-1 text-sm text-text-2">{ROLE_POWERS[pendingRole]}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={commitRoleChange}
                  className="min-h-11 rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-60"
                >
                  {pending ? "Changing…" : "Yes, change access"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setConfirmingRole(false);
                    setPendingRole(account.role);
                    setError(null);
                  }}
                  className="min-h-11 rounded-control border border-divider px-4 text-sm text-text-2 transition-colors hover:text-text disabled:opacity-60"
                >
                  Keep as is
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-text">
                {ROLE_LABELS[account.role]} → {ROLE_LABELS[pendingRole]}. Nothing has changed yet.
              </p>
              <p className="mt-1 text-sm text-text-2">{ROLE_POWERS[pendingRole]}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmingRole(true)}
                  className="min-h-11 rounded-control border border-blue px-4 text-sm text-text transition-colors hover:bg-blue/10"
                >
                  Change access
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingRole(account.role);
                    setError(null);
                  }}
                  className="min-h-11 rounded-control border border-divider px-4 text-sm text-text-2 transition-colors hover:text-text"
                >
                  Keep as is
                </button>
              </div>
            </>
          )}
        </section>
      )}

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-5">
        <Field label="Exam date">
          {editing ? (
            <>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                // The Field wrapper in this file is a <div><p>, not the <label>
                // that the identically named component in ContentFields renders,
                // so this input has no implicit label to inherit.
                aria-label="Exam date"
                className="min-h-11 rounded-control border border-input-border bg-canvas px-2 text-xs text-text"
              />
              {/* A span, not a div: Field puts its children inside a <p>. */}
              <span className="mt-1 block text-text-3">
                Optional. Sets the SAT countdown on this student&rsquo;s own dashboard.
              </span>
            </>
          ) : (
            shortDate(account.examDate)
          )}
        </Field>
        <Field label="Joined">{shortDate(account.createdAt)}</Field>
        <Field label="Answered">{account.answered.toLocaleString("en-US")}</Field>
        <Field label="Accuracy">
          {account.accuracyPercent === null ? "—" : `${account.accuracyPercent}%`}
        </Field>
        <Field label="Last active">{shortDate(account.lastActiveAt)}</Field>
      </div>

      {notice && (
        <p role="status" className="mt-2 text-sm break-words text-green">
          {notice}
        </p>
      )}
      {error && <p className="mt-2 text-xs text-red">{error}</p>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-text-3">{label}</p>
      <p className="mt-0.5 text-text-2">{children}</p>
    </div>
  );
}
