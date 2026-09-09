import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROLES, isAdminLevel, isDeveloper, isStaffRole, mentorSubject } from "@/lib/roles";

const ROOT = path.resolve(__dirname, "..");

// The five-role model, pinned. Every admin guard in the app reduces to these
// four predicates, so a change here is a change to who can reach what.

describe("roles", () => {
  test("there are exactly five roles", () => {
    assert.deepEqual([...ROLES], ["developer", "owner", "math_mentor", "english_mentor", "student"]);
  });

  test("only the student is not staff", () => {
    assert.equal(isStaffRole("student"), false);
    for (const r of ROLES.filter((x) => x !== "student")) assert.equal(isStaffRole(r), true, r);
  });

  test("only developer and owner are admin-level", () => {
    assert.equal(isAdminLevel("developer"), true);
    assert.equal(isAdminLevel("owner"), true);
    assert.equal(isAdminLevel("math_mentor"), false);
    assert.equal(isAdminLevel("english_mentor"), false);
    assert.equal(isAdminLevel("student"), false);
  });

  test("only the developer may assign roles", () => {
    assert.equal(isDeveloper("developer"), true);
    for (const r of ROLES.filter((x) => x !== "developer")) assert.equal(isDeveloper(r), false, r);
  });

  test("mentors are scoped to one subject and nobody else is scoped at all", () => {
    assert.equal(mentorSubject("math_mentor"), "math");
    assert.equal(mentorSubject("english_mentor"), "english");
    assert.equal(mentorSubject("developer"), null);
    assert.equal(mentorSubject("owner"), null);
    assert.equal(mentorSubject("student"), null);
  });
});

// ---------------------------------------------------------------------------
// THE GATE ITSELF, NOT ONLY THE PREDICATE BEHIND IT.
//
// isStaffRole("student") === false is asserted above, and that is worth
// having, but it proves a function - not that anything calls it. Every
// /app/admin route is screened by ONE line in the segment layout, and if a
// refactor dropped that line every test in this file would still pass while
// the whole admin area became reachable by any signed-in student.
//
// Verified live as staff on production while this was written: all twelve
// admin routes render for a Developer. What could not be re-tested by hand is
// the student's side of it, because that needs a second real session - which
// is exactly the case a test should carry rather than a person.
//
// notFound() and not redirect(), deliberately: a 404 does not confirm to a
// student that the route exists.

describe("every admin route is screened server-side before it renders", () => {
  const layout = readFileSync(path.join(ROOT, "src/app/app/admin/layout.tsx"), "utf8");
  const code = layout.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  test("the segment layout refuses a non-staff role", () => {
    assert.match(
      code,
      /if\s*\(!isStaffRole\([^)]*\)\)\s*notFound\(\)/,
      "the /app/admin layout no longer turns a non-staff role away; every admin " +
        "page under it is reachable by any signed-in student"
    );
  });

  test("the role it checks is the server's, not one passed in", () => {
    // A prop or a search param would be the caller's claim about who they are.
    assert.match(code, /await\s+syncCurrentProfile\(\)/);
    assert.doesNotMatch(code, /searchParams|props\.role/);
  });

  test("it is a 404, not a redirect that confirms the route exists", () => {
    assert.match(code, /notFound/);
    assert.doesNotMatch(code, /redirect\(/);
  });
});
