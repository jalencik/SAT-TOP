import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  ENGLISH_LEVELS,
  ENGLISH_LEVEL_LABELS,
  cleanFullName,
  cleanLocale,
  cleanMentorSlug,
  cleanPhone,
  cleanTelegram,
  isEnglishLevel,
  prettyMentorName,
  telegramLink,
} from "@/lib/lesson-signups";

// A PUBLIC WRITE ENDPOINT, WHICH IS A DIFFERENT ANIMAL FROM EVERY OTHER
// ONE IN THIS CODEBASE.
//
// Every other table the app writes to is written by a signed-in student, and
// CLAUDE.md non-negotiable #3 - "every DB read of user data filters by the
// signed-in user's id" - does the heavy lifting: the id is the ceiling, the
// scope and the audit trail all at once. The book-a-lesson form has no signed
// in anybody. Nobody has proved who they are, nobody can be billed for
// abusing it, and the address is public on the landing page.
//
// That removes the one guard the rest of the app leans on and leaves three
// problems in its place, which is what this file is about:
//
//   1. WHAT THE RATE LIMIT COUNTS AGAINST when there is no user id. Nothing
//      here is trustworthy, so the answer is "several imperfect things at
//      once, each bounding a different way of getting round the others".
//   2. WHAT IS TRUSTED. Nothing the caller sends. The page validates as the
//      student types so the answer is instant, and that check is a courtesy;
//      the action re-does all of it because a public endpoint is spoken to by
//      scripts, not by forms.
//   3. WHAT COMES BACK. A real name and a real phone number of a child are in
//      that table. An error sentence that varies with WHY a submission was
//      refused is a free oracle - "is this number already registered?" - so
//      every refusal is deliberately identical.
//
// The pure half (validation) is imported and run for real. The action and the
// admin page cannot be imported under --conditions=react-server, so those are
// source-text assertions, the house pattern.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true on this repo, so "\n" on disk is really "\r\n" and any
// pattern that spans a line break silently misses.
const read = (p: string) =>
  readFileSync(path.join(ROOT, p), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/&apos;|&rsquo;/g, "'");

// These files explain themselves at length and the comments name the very
// identifiers being asserted on, so a sweep that reads them proves nothing.
const stripComments = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const ACTION = "src/lib/lesson-signups-action.ts";
const CONTRACT = "src/lib/lesson-signups.ts";
// SQL says "--" where TypeScript says "//", and this migration explains at
// length what it deliberately does NOT do - so a sweep for "unique ... phone"
// that reads the comments finds the sentence promising there isn't one.
const stripSql = (src: string) => src.replace(/^\s*--.*$/gm, "");

// The public endpoint on its own. Several assertions below are about what the
// WRITER does, and the two staff readers in the same file legitimately do
// things the writer must not - counting the table, for one.
function submitBody(): string {
  const src = stripComments(read(ACTION));
  const at = src.indexOf("export async function submitLessonSignup");
  const end = src.indexOf("export type LessonSignupRow", at);
  return src.slice(at, end === -1 ? src.length : end);
}
const ADMIN_PAGE = "src/app/app/admin/signups/page.tsx";
const ADMIN_HOME = "src/app/app/admin/page.tsx";
const MIGRATION = "supabase/migrations/20260919170000_a_lesson_signup_is_staff_only.sql";

// ---------------------------------------------------------------------------
// The contract the book-a-lesson page codes against
// ---------------------------------------------------------------------------

describe("the six English levels are a closed set", () => {
  test("they are exactly the six, in the order the page offers them", () => {
    assert.deepEqual(
      [...ENGLISH_LEVELS],
      ["beginner", "elementary", "intermediate", "upper_intermediate", "advanced", "not_sure"],
    );
  });

  test("every one of them has words the owner can read", () => {
    // The admin screen shows this, not the stored value. "upper_intermediate"
    // is a database value; "Upper intermediate" is English.
    for (const level of ENGLISH_LEVELS) {
      const label = ENGLISH_LEVEL_LABELS[level];
      assert.ok(label && label.length > 0, `${level} has no label`);
      assert.ok(!label.includes("_"), `${level} is shown as its stored value`);
    }
  });

  test("anything that is not one of the six is refused", () => {
    for (const bad of ["expert", "", "BEGINNER", "not sure", "__proto__", "constructor"]) {
      assert.equal(isEnglishLevel(bad), false, `${JSON.stringify(bad)} was accepted`);
    }
    for (const bad of [null, undefined, 0, 1, {}, [], ["beginner"]]) {
      assert.equal(isEnglishLevel(bad), false, `${JSON.stringify(bad)} was accepted`);
    }
    for (const level of ENGLISH_LEVELS) assert.equal(isEnglishLevel(level), true);
  });
});

// ---------------------------------------------------------------------------
// Validation, run for real
// ---------------------------------------------------------------------------

describe("a name is checked rather than trusted", () => {
  test("an ordinary name survives untouched", () => {
    const out = cleanFullName("  Dilnoza Karimova  ");
    assert.equal(out.ok && out.value, "Dilnoza Karimova");
  });

  test("Uzbek and Cyrillic letters are names too", () => {
    for (const name of ["G'ulom O'rinov", "Шахзод Каримов", "Sherzod"]) {
      const out = cleanFullName(name);
      assert.ok(out.ok, `${name} was refused`);
    }
  });

  test("an empty or one-character name is refused", () => {
    for (const bad of ["", "   ", "A", "\n\n"]) {
      assert.equal(cleanFullName(bad).ok, false, `${JSON.stringify(bad)} was accepted`);
    }
  });

  test("a name with no letter in it at all is refused", () => {
    // "12345678" and "!!!!" are what a script sends, not what a person types.
    for (const bad of ["12345678", "!!!!!!", "...."]) {
      assert.equal(cleanFullName(bad).ok, false, `${JSON.stringify(bad)} was accepted`);
    }
  });

  test("a novel pasted into the name box is refused, not stored", () => {
    assert.equal(cleanFullName("a".repeat(5000)).ok, false);
  });

  test("line breaks cannot travel inside a name", () => {
    // The name is printed on the admin screen and could one day reach an email
    // subject line, which is where header injection starts.
    const out = cleanFullName("Dilnoza\r\nBcc: someone@example.com");
    assert.ok(out.ok);
    assert.ok(out.ok && !/[\r\n]/.test(out.value), "a line break survived");
  });

  test("anything that is not a string is refused", () => {
    for (const bad of [null, undefined, 42, {}, []]) {
      assert.equal(cleanFullName(bad).ok, false, `${JSON.stringify(bad)} was accepted`);
    }
  });
});

describe("a phone number is stored in one shape, or not at all", () => {
  test("every way a student might write their own number lands on the same string", () => {
    for (const written of [
      "+998 90 123 45 67",
      "+998901234567",
      "998901234567",
      "901234567",
      "90 123-45-67",
      "(90) 123 45 67",
      "  +998-90-123-45-67  ",
    ]) {
      const out = cleanPhone(written);
      assert.ok(out.ok, `${written} was refused`);
      assert.equal(out.ok && out.value, "+998901234567", `${written} normalised wrong`);
    }
  });

  test("it is stored ready to dial", () => {
    // The admin screen turns this into a tel: link the owner taps. A number
    // stored as "90 123 45 67" is not dialable from Tashkent or anywhere else.
    const out = cleanPhone("901234567");
    assert.ok(out.ok && /^\+998\d{9}$/.test(out.value));
  });

  test("a number that is not Uzbek is refused", () => {
    for (const bad of ["+1 555 0100", "+7 900 123 45 67", "+44 7700 900000"]) {
      assert.equal(cleanPhone(bad).ok, false, `${bad} was accepted`);
    }
  });

  test("a number with no real operator code behind it is refused", () => {
    // 00, 11, 12 and 19 are not codes anybody in Uzbekistan can be reached on.
    for (const bad of ["+998001234567", "+998111234567", "+998121234567", "+998191234567"]) {
      assert.equal(cleanPhone(bad).ok, false, `${bad} was accepted`);
    }
  });

  test("every real Uzbek mobile code is accepted", () => {
    // Refusing a real student's real number is the expensive failure here, not
    // accepting a fake one - a fake one costs a wasted call.
    for (const code of ["20", "33", "50", "55", "77", "88", "90", "91", "93", "94", "95", "97", "98", "99"]) {
      const out = cleanPhone(`+998${code}1234567`);
      assert.ok(out.ok, `+998${code}... was refused`);
    }
  });

  test("too few and too many digits are both refused", () => {
    for (const bad of ["", "9", "9012345", "+99890123456789012", "9".repeat(400)]) {
      assert.equal(cleanPhone(bad).ok, false, `${JSON.stringify(bad)} was accepted`);
    }
  });

  test("letters smuggled into a number do not become a number", () => {
    assert.equal(cleanPhone("90one23four567").ok, false);
  });

  test("anything that is not a string is refused", () => {
    for (const bad of [null, undefined, 998901234567, {}, []]) {
      assert.equal(cleanPhone(bad).ok, false, `${JSON.stringify(bad)} was accepted`);
    }
  });
});

describe("a Telegram handle is optional, and checked when it is there", () => {
  test("it arrives with or without the @ and is stored one way", () => {
    for (const written of ["@dilnoza_k", "dilnoza_k", "  @dilnoza_k ", "t.me/dilnoza_k", "https://t.me/dilnoza_k"]) {
      const out = cleanTelegram(written);
      assert.ok(out.ok, `${written} was refused`);
      assert.equal(out.ok && out.value, "dilnoza_k", `${written} normalised wrong`);
    }
  });

  test("leaving it blank is not an error", () => {
    for (const blank of ["", "   ", "@", undefined, null]) {
      const out = cleanTelegram(blank);
      assert.ok(out.ok, `${JSON.stringify(blank)} was treated as an error`);
      assert.equal(out.ok && out.value, null);
    }
  });

  test("something that cannot be a Telegram account is refused", () => {
    // Stored handles become a link the owner clicks. A handle that is really a
    // sentence, a URL or a script is a link pointed somewhere else.
    for (const bad of [
      "ab",
      "has space",
      "javascript:alert(1)",
      "https://example.com/phish",
      "a".repeat(40),
      "../../etc",
      "<script>",
    ]) {
      assert.equal(cleanTelegram(bad).ok, false, `${JSON.stringify(bad)} was accepted`);
    }
  });

  test("the link built from a stored handle can only ever point at Telegram", () => {
    assert.equal(telegramLink("dilnoza_k"), "https://t.me/dilnoza_k");
  });
});

describe("the two fields that say where a student came from never lose a signup", () => {
  test("a teacher that was linked from is kept", () => {
    assert.equal(cleanMentorSlug("ulugbek-nishonov"), "ulugbek-nishonov");
  });

  test("a nonsense teacher is dropped, not refused", () => {
    // This is attribution, not the booking. A student must never lose their
    // place because somebody shared a link with a mangled address.
    for (const bad of ["../../admin", "<script>", "a".repeat(400), "", null, undefined, 7]) {
      assert.equal(cleanMentorSlug(bad), null, `${JSON.stringify(bad)} survived`);
    }
  });

  test("the language they read the page in is kept, and anything else becomes English", () => {
    assert.equal(cleanLocale("uz"), "uz");
    assert.equal(cleanLocale("en"), "en");
    for (const bad of ["ru", "", null, undefined, 7, {}]) {
      assert.equal(cleanLocale(bad), "en", `${JSON.stringify(bad)} was kept`);
    }
  });

  test("a stored teacher is shown to the owner as a name, not as an address", () => {
    assert.equal(prettyMentorName("ulugbek-nishonov"), "Ulugbek Nishonov");
    assert.equal(prettyMentorName(null), null);
  });
});

// ---------------------------------------------------------------------------
// The rate limit, which is the whole defence
// ---------------------------------------------------------------------------

describe("an open endpoint is rate limited on something, because there is no user id", () => {
  const src = stripComments(read(ACTION));
  const submit = submitBody();

  test("it claims a slot atomically rather than counting its own table", () => {
    // The lesson of migration 20260908140000: count-then-insert is not a rate
    // limit, because nothing sits between the count and the insert. Scoped to
    // the writer - countLessonSignups() below it counts the table on purpose,
    // for the tile, and that is not a ceiling.
    assert.ok(src.includes("claim_rate_limit_slot"), "nothing is claimed");
    const counts = submit.match(/from\("lesson_signups"\)[\s\S]{0,200}?count:\s*"exact"/g) || [];
    assert.deepEqual(counts, [], "the ceiling is being decided by counting the table again");
  });

  test("both windows go into one claim, so one action cannot earn two refusals", () => {
    // Claiming the spacing and the daily ceiling separately would let a
    // request already over its daily limit consume the spacing slot on the way
    // past - migration 20260908140000 says why at length.
    const rpc = /claim_rate_limit_slot[\s\S]{0,400}?\}\)/.exec(src);
    assert.ok(rpc, "the claim is not an rpc call");
    for (const arg of ["p_short_window_secs", "p_max_in_short", "p_day_window_secs", "p_max_in_day"]) {
      assert.ok(rpc[0].includes(arg), `${arg} is not part of the claim`);
    }
    assert.equal(
      (src.match(/claim_rate_limit_slot/g) || []).length,
      1,
      "more than one place claims a slot, so the three buckets can drift apart",
    );
  });

  test("it is keyed on the sender, on the number being claimed, and on everything at once", () => {
    // Three buckets, because each one alone is beatable:
    //   - one address can be behind a whole school (Uzbek mobile carriers put
    //     thousands of phones behind one address), so the address alone cannot
    //     be strict;
    //   - the phone number bounds somebody re-sending the same number from
    //     many addresses;
    //   - the global bucket is what is left when both are rotated.
    for (const kind of ["lesson_signup_ip", "lesson_signup_phone", "lesson_signup_all"]) {
      assert.ok(submit.includes(kind), `no ${kind} bucket`);
    }
    assert.equal(
      (submit.match(/claimSlot\(/g) || []).length,
      3,
      "a bucket has been added or dropped",
    );
  });

  test("no bucket is keyed on anything the caller can simply choose", () => {
    // A key taken from the request body is a key the sender picks, which is
    // not a rate limit at all. The address comes from the platform's own
    // header, and the phone is the normalised one this module produced.
    assert.ok(
      /x-nf-client-connection-ip/.test(src),
      "the address is not read from the header Netlify sets itself",
    );
  });

  test("the address and the number are hashed before they are used as a key", () => {
    // rate_limit_slots would otherwise become a second, undeclared copy of
    // every caller's address and every student's phone number.
    assert.ok(/createHash\(\s*"sha256"\s*\)/.test(src), "nothing is hashed");
  });

  test("a claim that cannot be read is not permission to write", () => {
    // Fail closed. An unreadable claim on an endpoint nobody signed in for is
    // the exact moment the flood door would otherwise be open. The claim
    // helper reports three outcomes rather than a boolean precisely so that
    // "the database did not answer" cannot be mistaken for "yes".
    assert.ok(
      /if\s*\(error\)\s*\{[\s\S]{0,200}?return\s+"broken"/.test(src),
      "a claim whose rpc errored does not report itself as broken",
    );
    // Every one of the three call sites must treat anything that is not an
    // outright grant as a refusal to write.
    const guards = submit.match(/!==\s*"granted"|===\s*"broken"/g) || [];
    assert.ok(
      guards.length >= 3,
      `a bucket's outcome is not checked before writing (saw ${guards.length} of 3)`,
    );
    assert.ok(
      !/===\s*"refused"\s*\)\s*\{[\s\S]{0,120}?insert\(/.test(submit),
      "a refused claim reaches the insert",
    );
  });

  test("nothing is written before every bucket has been claimed", () => {
    const lastClaim = submit.lastIndexOf("claimSlot(");
    const insert = submit.indexOf(".insert(");
    assert.ok(lastClaim !== -1 && insert !== -1, "no claim or no insert");
    assert.ok(lastClaim < insert, "the row is written before the last limit is claimed");
  });
});

describe("the action re-checks everything the page already checked", () => {
  const src = stripComments(read(ACTION));

  test("it runs the shared validators rather than trusting the body", () => {
    for (const fn of ["cleanFullName", "cleanPhone", "cleanTelegram", "cleanMentorSlug", "cleanLocale", "isEnglishLevel"]) {
      assert.ok(src.includes(fn), `${fn} is never called`);
    }
  });

  test("validation happens before the first claim, so a refusal costs no slot", () => {
    const body = submitBody();
    const validated = body.lastIndexOf("cleanPhone(");
    const claim = body.indexOf("claimSlot(");
    assert.ok(validated !== -1 && claim !== -1, "no validation or no claim in the endpoint");
    assert.ok(validated < claim, "a malformed body burns a real student's slot");
  });

  test("the level is checked against the closed set, not against a string", () => {
    assert.ok(/isEnglishLevel\(/.test(src));
  });
});

describe("no refusal tells a stranger anything about who is already in the table", () => {
  const src = stripComments(read(ACTION));

  test("the table is never read by phone number", () => {
    // "Is +998901234567 already registered?" must not be answerable by
    // watching what comes back. Nothing here looks a number up at all.
    assert.ok(
      !/from\("lesson_signups"\)[\s\S]{0,200}?\.eq\(\s*"phone"/.test(src),
      "the action looks a phone number up, which is the oracle",
    );
    assert.ok(!/\.select\([\s\S]{0,80}?phone/.test(src) || !/\.eq\(\s*"phone"/.test(src));
  });

  test("every refusal comes back identical", () => {
    // The page prints its own written failure, in the student's own language,
    // when the error is empty (see src/lib/lesson-signup-content.ts). So an
    // empty string is both the right thing for a bilingual page and the
    // strongest possible non-oracle: no refusal can be told from another.
    const refusals = [...src.matchAll(/ok:\s*false[^}]*}/g)].map((m) => m[0]);
    assert.ok(refusals.length > 0, "the action never refuses anything");
    for (const refusal of refusals) {
      assert.match(
        refusal,
        /error:\s*""/,
        `a refusal carries a sentence of its own: ${refusal}`,
      );
    }
  });

  test("the real reason goes to the server log instead", () => {
    assert.ok(/console\.(warn|error)\(/.test(src), "a refusal is invisible to everybody");
  });

  test("the phone number itself is never logged", () => {
    // The log is the one place the number could leak out of the table it is
    // locked inside.
    const logs = [...src.matchAll(/console\.\w+\(([\s\S]{0,300}?)\);/g)].map((m) => m[1]);
    for (const log of logs) {
      assert.ok(!/\bphone\b(?!Hash)/.test(log), `a phone number is being logged: ${log}`);
    }
  });
});

// ---------------------------------------------------------------------------
// The module boundary: this is the file a browser bundle reaches through
// ---------------------------------------------------------------------------

describe("the contract module is safe for the public page to import", () => {
  // Comments stripped: this file explains the boundary by naming the very
  // modules it must not import.
  const src = stripComments(read(CONTRACT));

  test("it pulls in nothing server-only", () => {
    // The book-a-lesson form is a client component and takes ENGLISH_LEVELS'
    // sibling exports from here. A "server-only" import anywhere behind this
    // file is a build error; a Supabase import behind it would be the
    // service-role key in a browser bundle.
    for (const banned of ["server-only", "@/lib/supabase/server", "@clerk/nextjs"]) {
      assert.ok(!src.includes(banned), `${banned} is reachable from the contract module`);
    }
  });

  test("it does not define a server action inline", () => {
    const body = src;
    // MEASURED, not guessed. A module a client component imports cannot hold
    // `export async function f() { "use server"; ... }` - Turbopack refuses
    // the build outright with "It is not allowed to define inline 'use
    // server' annotated Server Actions in Client Components". The action lives
    // in its own "use server" module and is re-exported from here, which is
    // the one shape that builds.
    assert.ok(
      !/\{\s*"use server";/.test(body),
      "an inline 'use server' here fails the production build",
    );
    assert.ok(
      !/^\s*"use server";/.test(body),
      "a whole-file 'use server' here cannot export ENGLISH_LEVELS",
    );
    assert.match(
      body,
      /export\s*\{\s*submitLessonSignup\s*\}\s*from\s*"@?\/?[^"]*lesson-signups-action"/,
      "submitLessonSignup is not re-exported from the action module",
    );
  });

  test("the action module is the one carrying the directive", () => {
    assert.match(read(ACTION), /^"use server";/);
  });
});

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------

describe("the table holding children's names and phone numbers is staff-only", () => {
  const sql = stripSql(read(MIGRATION));

  test("it exists, with the columns the owner asked for", () => {
    assert.match(sql, /create table if not exists public\.lesson_signups/);
    for (const column of ["full_name", "phone", "telegram", "english_level", "mentor_slug", "locale", "created_at"]) {
      assert.ok(new RegExp(`\\b${column}\\b`).test(sql), `no ${column} column`);
    }
  });

  test("row level security is on", () => {
    assert.match(sql, /alter table public\.lesson_signups enable row level security/);
  });

  test("no policy lets anybody in", () => {
    // RLS with zero policies is how every other table here is closed: the
    // service-role client bypasses both, and nothing else can read a row.
    assert.ok(!/create policy/i.test(sql), "a policy was added to a staff-only table");
  });

  test("the grants are revoked from anon and authenticated", () => {
    assert.match(sql, /revoke all on table public\.lesson_signups from [^;]*anon/);
    assert.match(sql, /revoke all on table public\.lesson_signups from [^;]*authenticated/);
  });

  test("the six levels are pinned in the database too", () => {
    // The action checks them, and so does Postgres - so a row written by hand,
    // by a script, or by a future caller that forgot cannot hold a seventh.
    const check = /english_level[\s\S]{0,200}?check\s*\([\s\S]{0,300}?\)/.exec(sql);
    assert.ok(check, "english_level has no check constraint");
    for (const level of ENGLISH_LEVELS) {
      assert.ok(check[0].includes(`'${level}'`), `${level} missing from the constraint`);
    }
  });

  test("the phone column can only hold a dialable number", () => {
    assert.match(sql, /phone[\s\S]{0,200}?\+998/);
  });

  test("there is no unique index on the phone, because that would be the oracle", () => {
    // A unique index turns a second submission into a 23505 the caller can
    // see. Duplicates are cheap; telling a stranger that a number is already
    // in the table is not.
    //
    // Read against the statements only. The table's own COMMENT explains that
    // there is deliberately no such index, and a sweep that reads the
    // explanation fails on the promise it is checking.
    const at = sql.indexOf("comment on");
    const statements = at === -1 ? sql : sql.slice(0, at);
    assert.ok(
      !/unique[\s\S]{0,80}?\bphone\b/i.test(statements),
      "a unique constraint on the phone leaks who is already registered",
    );
  });

  test("the newest rows are cheap to read", () => {
    assert.match(sql, /create index[\s\S]{0,120}?lesson_signups[\s\S]{0,120}?created_at desc/);
  });
});

// ---------------------------------------------------------------------------
// The admin screen
// ---------------------------------------------------------------------------

describe("the sign-ups screen is behind the same gate as every other admin page", () => {
  const src = stripComments(read(ADMIN_PAGE));

  test("it checks the role on the server before it reads anything", () => {
    const guard = src.indexOf("if (!isStaffRole(profile.role)) notFound();");
    assert.ok(guard !== -1, "no isStaffRole guard");
    const firstRead = Math.min(
      ...["listLessonSignups", "countLessonSignups", "getSiteContent"]
        .map((name) => src.indexOf(name + "("))
        .filter((i) => i !== -1),
    );
    assert.ok(guard < firstRead, "the guard runs after the data read");
  });

  test("it is a 404, not a redirect that confirms the address exists", () => {
    assert.match(src, /notFound\(\)/);
    assert.ok(!/redirect\(/.test(src));
  });

  test("the role it trusts is the server's, never one passed in", () => {
    assert.match(src, /await\s+syncCurrentProfile\(\)/);
  });
});

describe("the sign-ups screen never loads a list that grows forever", () => {
  const page = stripComments(read(ADMIN_PAGE));
  const action = stripComments(read(ACTION));

  test("the reader caps what it will return, whatever it is asked for", () => {
    // This list only ever grows. Without a ceiling in the READER, a page
    // parameter is one typed number away from pulling every row ever written
    // onto a phone on a mobile connection.
    assert.ok(/\.range\(|\.limit\(/.test(action), "the read is unbounded");
    assert.ok(
      /Math\.min\(/.test(action),
      "nothing clamps the page size, so the caller chooses how much to fetch",
    );
  });

  test("the screen asks for a page at a time", () => {
    assert.ok(/searchParams/.test(page), "there is no way to reach an older page");
  });

  test("the whole table is never counted into the browser as rows", () => {
    assert.ok(
      /count:\s*"exact",\s*head:\s*true/.test(action),
      "the total is being worked out by fetching rows",
    );
  });
});

describe("the sign-ups screen speaks to the owner, who has never written code", () => {
  const src = stripComments(read(ADMIN_PAGE));
  const prose = src.replace(/\s+/g, " ");

  test("it never prints a stored value where a word belongs", () => {
    assert.ok(
      /ENGLISH_LEVEL_LABELS/.test(src),
      "the English level is shown as it is stored, e.g. upper_intermediate",
    );
  });

  test("it uses none of the words he has told me he has no use for", () => {
    const BANNED = /\b(?:slugs?|payloads?|locales?|MIME|user[- ]agents?|sessions?|nulls?|rows?)\b/i;
    const visible: string[] = [];
    for (const m of src.matchAll(/>([^<>{}]+)</g)) visible.push(m[1]);
    for (const line of src.split("\n")) {
      if (/\b(?:import|from)\b/.test(line)) continue;
      if (/className=|href=/.test(line)) continue;
      for (const m of line.matchAll(/"([^"\\]*)"/g)) visible.push(m[1]);
    }
    const offenders = visible
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter((s) => s && BANNED.test(s));
    assert.deepEqual(offenders, [], "jargon left on the sign-ups screen");
  });

  test("the phone number is something he can act on with one tap", () => {
    assert.match(src, /href=\{`tel:/, "the number is not dialable");
  });

  test("a Telegram handle is a link to that account", () => {
    assert.ok(/telegramLink\(/.test(src), "the handle is printed but not linked");
  });

  test("every control on it clears the 44px minimum", () => {
    // CLAUDE.md non-negotiable #6. Read on a phone, by somebody who is
    // usually walking.
    const anchors = [...src.matchAll(/<(?:a|Link)\b[\s\S]{0,400}?>/g)].map((m) => m[0]);
    assert.ok(anchors.length > 0, "no links found at all");
    for (const anchor of anchors) {
      if (/BackLink/.test(anchor)) continue; // carries its own tap target
      assert.ok(
        /min-h-11/.test(anchor),
        `a link below the 44px minimum: ${anchor.slice(0, 120)}`,
      );
    }
  });

  test("it says something in the owner's voice when nobody has signed up yet", () => {
    assert.ok(
      /Nobody has asked/i.test(prose),
      "there is no written empty state, so an empty table looks like a broken page",
    );
  });

  test("no raw hex colour anywhere on it", () => {
    // CLAUDE.md: design tokens, never a raw hex in a component.
    assert.deepEqual(src.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], []);
  });

  test("no number on it is written into the page", () => {
    // CLAUDE.md: never hardcode student statistics in the UI.
    assert.ok(!/>\s*\d{2,}\s*</.test(src), "a count is typed into the markup");
  });
});

describe("the admin home page carries a tile for it", () => {
  const src = stripComments(read(ADMIN_HOME));

  test("it links to the screen", () => {
    assert.match(src, /href="\/app\/admin\/signups"/);
  });

  test("its number is counted, never typed", () => {
    const tile = src.slice(src.indexOf('href="/app/admin/signups"'));
    const card = tile.slice(0, tile.indexOf("/>") + 2);
    assert.ok(/value=\{[a-zA-Z]/.test(card), `the tile's number is a literal: ${card}`);
  });

  test("the count is fetched with everything else, not one round trip later", () => {
    assert.ok(/countLessonSignups/.test(src), "no count is read");
    const promiseAll = src.indexOf("Promise.all(");
    const count = src.indexOf("countLessonSignups()");
    assert.ok(promiseAll !== -1 && count > promiseAll, "the count is read outside the batch");
  });

  test("the guard still runs before every read on that page", () => {
    // Pinned by tests/a11y.test.ts too (ROLE-05); repeated here because this
    // change adds a read to that Promise.all and it would be an easy one to
    // put above the guard.
    const guard = src.indexOf("if (!isStaffRole(profile.role)) notFound();");
    const reads = src.indexOf("Promise.all(");
    assert.ok(guard !== -1 && reads !== -1 && guard < reads);
  });
});

describe("only staff can read a sign-up back out", () => {
  const src = stripComments(read(ACTION));

  test("both readers check the role first", () => {
    for (const fn of ["listLessonSignups", "countLessonSignups"]) {
      const at = src.indexOf(`export async function ${fn}`);
      assert.ok(at !== -1, `${fn} is missing`);
      const body = src.slice(at, at + 700);
      assert.ok(
        /requireStaffAdmin\(\)/.test(body),
        `${fn} is a public endpoint with no role check`,
      );
    }
  });

  test("the writer is the only export that is not guarded", () => {
    // Every export of a "use server" module is a public HTTP address. There
    // must be exactly one that anybody may call, and it is the form's.
    const exports = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    const unguarded = exports.filter((name) => {
      const at = src.indexOf(`export async function ${name}`);
      return !/requireStaffAdmin\(\)/.test(src.slice(at, at + 700));
    });
    assert.deepEqual(unguarded, ["submitLessonSignup"]);
  });

  test("nothing but an async function is exported, because the bundler is unforgiving", () => {
    // THE BUG THIS EXISTS FOR, and it cost a working form.
    //
    // A "use server" module may export ONLY async functions. One `export
    // const` does not fail that one line - the bundler throws away the WHOLE
    // module, and every importer then reads "the module has no exports at
    // all". typecheck, lint and build all stayed green. The form simply never
    // reached the server, and the only way to see it was to press the button.
    //
    // The test above collects `export async function` and says nothing about
    // anything else, which is exactly how `export const SIGNUPS_PER_PAGE = 50`
    // sat here unnoticed. This one reads every export instead. A constant the
    // admin screen needs belongs in src/lib/lesson-signups.ts, next to
    // ENGLISH_LEVELS, for this reason and no other.
    const exported = [...src.matchAll(/^export\s+(.*)$/gm)].map((m) => m[1].trim());
    assert.ok(exported.length > 0, "no exports found at all - has the file moved?");
    const illegal = exported.filter(
      (line) => !line.startsWith("async function ") && !line.startsWith("type "),
    );
    assert.deepEqual(
      illegal,
      [],
      'a "use server" module may export only async functions (types are erased). ' +
        `Move to src/lib/lesson-signups.ts: ${illegal.join(" | ")}`,
    );
  });
});
