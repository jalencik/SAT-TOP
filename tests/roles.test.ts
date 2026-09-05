import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ROLES, isAdminLevel, isDeveloper, isStaffRole, mentorSubject } from "@/lib/roles";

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
