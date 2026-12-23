import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ENGLISH_LEVELS, cleanFullName, cleanPhone, cleanTelegram } from "@/lib/lesson-signups";
import {
  COPY,
  DEFAULT_LOCALE,
  LESSON_SIGNUP_IN_UZBEK,
  LESSON_SIGNUP_PATH,
  LEVEL_COPY,
  LEVEL_ORDER,
  LOCALES,
  MAX_NAME_CHARS,
  MENTOR_PARAM,
  PHONE_DIGITS,
  PHONE_PREFIX,
  bookALessonHref,
  cannotBeTelegram,
  fill,
  formatPhoneDigits,
  fullPhone,
  hasRealCode,
  isCompletePhone,
  isName,
  otherLocale,
  phoneDigits,
} from "@/lib/lesson-signup-content";

// A HEADLINE IS NO LONGER ONE STRING. It is a list of segments, so that each
// language can name the two words it wants drawn in brand yellow and brand
// blue - the note in lesson-signup-content.ts says why that decision cannot be
// made by searching the sentence. Everything below that used to read the
// headline as a sentence reads it through here.
const headlineText = (locale: keyof typeof COPY) =>
  COPY[locale].headline.map((segment) => segment.text).join("");

// The two keys written as segment lists rather than sentences. Kept as one
// list so a third can be added in one place, and so the colour rule below
// sweeps all of them rather than whichever one somebody remembered.
const SEGMENTED = ["headline", "successTitle"] as const;

// The comparable text of ANY copy value, so the sweeps over the whole deck do
// not each have to know which keys are strings and which are segment lists.
const asText = (value: unknown): string =>
  typeof value === "string"
    ? value
    : Array.isArray(value)
      ? value.map((segment) => (segment as { text: string }).text).join("")
      : "";

// THE BOOK-A-LESSON PAGE, AND THE FOUR WAYS IT CAN QUIETLY STOP WORKING.
//
// The page is modelled on a competitor's sales page (ieltsbooster.uz/sales):
// a small pill, a today-only headline, then name / phone / Telegram and a
// choice. What it deliberately does NOT take from that page is the pressure -
// their "91.1% o'quvchilar tanladi" is a number nobody can check, aimed at
// 15-year-olds, and CLAUDE.md bans hardcoded student statistics outright. The
// sweep below fails if one ever appears here.
//
// The four rules that are easy to break by accident:
//
//   1. A string gets written in English and never in Uzbek. TypeScript catches
//      a MISSING key because COPY is a Record over both locales; it cannot
//      catch an Uzbek value that is still the English sentence, so that is
//      checked here.
//   2. The language toggle wipes the form. It is the one interaction that
//      re-renders everything on the page, and a student who typed their number
//      and then tapped "O'zbekcha" must not lose it.
//   3. A level loses its description and goes back to being a bare CEFR code.
//      "B1" tells a 15-year-old nothing about themselves.
//   4. The mentor cards stop carrying WHO was chosen, so the page greets
//      everybody the same way and the mentor never learns they were asked for.
//
// The copy module is plain data with no React in it, so it is imported and
// tested directly. The page and the form are a server component and a client
// component, which cannot be imported under --conditions=react-server, so
// those are source-text assertions - the house pattern (see
// tests/public-surface-measure.test.ts).

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true on this repo, so every "\n" on disk is "\r\n". Any regex
// below that spans a line break would otherwise fail for a reason that has
// nothing to do with the page.
const read = (p: string) =>
  readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
// This codebase quotes the copy it rejected while explaining why, so a comment
// recording "the competitor says 91.1%" must not itself trip the check that
// nothing on the page says 91.1%.
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const FORM = "src/components/landing/LessonSignupForm.tsx";
const PAGE = "src/app/book-a-lesson/page.tsx";
const TEACHERS = "src/components/landing/Teachers.tsx";

const form = () => stripComments(read(FORM));
const page = () => stripComments(read(PAGE));
const teachers = () => stripComments(read(TEACHERS));

// ---------------------------------------------------------------------------
// 1 - BOTH LANGUAGES, EVERY STRING
// ---------------------------------------------------------------------------

describe("the page exists in both languages, and English is the default", () => {
  test("the two locales are en and uz, and nothing else", () => {
    assert.deepEqual([...LOCALES], ["en", "uz"]);
  });

  test("English is what an unswitched visitor gets", () => {
    // The owner: "it should be in english default, and it should be able to be
    // switched between uzbek and english".
    assert.equal(DEFAULT_LOCALE, "en");
  });

  test("the switch is a real toggle in both directions", () => {
    assert.equal(otherLocale("en"), "uz");
    assert.equal(otherLocale("uz"), "en");
  });

  test("every string the page can print exists in both languages", () => {
    const en = Object.keys(COPY.en).sort();
    const uz = Object.keys(COPY.uz).sort();
    assert.deepEqual(uz, en, "the two copy decks no longer hold the same keys");
    assert.ok(
      en.length >= 20,
      `only ${en.length} strings - has the deck been gutted?`,
    );
    for (const key of en) {
      for (const locale of LOCALES) {
        const value = COPY[locale][key as keyof (typeof COPY)["en"]];
        // Some keys are segment lists rather than sentences, so that each
        // language can pick its own brand-coloured words. They are still
        // required to exist in both languages and to have words in them; they
        // are just not required to be strings. Detected by shape rather than
        // by name, so adding a third cannot quietly skip this sweep.
        if (Array.isArray(value)) {
          assert.ok(
            (SEGMENTED as readonly string[]).includes(key),
            `${locale}.${key} is a list but is not declared in SEGMENTED`,
          );
          assert.ok(
            asText(value).trim().length > 0,
            `${locale}.${key} has no words in it`,
          );
          continue;
        }
        assert.ok(
          !(SEGMENTED as readonly string[]).includes(key),
          `${locale}.${key} is declared segmented but is not a list`,
        );
        assert.equal(
          typeof value,
          "string",
          `${locale}.${key} is not a string`,
        );
        assert.ok(
          (value as string).trim().length > 0,
          `${locale}.${key} is empty`,
        );
      }
    }
  });

  test("no Uzbek string is still the English one", () => {
    // The failure this catches is a half-done translation pass, which reads as
    // a finished page until an Uzbek speaker meets an English sentence in the
    // middle of the form.
    //
    // One value is legitimately identical in both decks and is named here
    // rather than waved through by a loose rule: a phone number pattern is
    // digits, and digits are digits in both languages.
    const SAME_IN_BOTH = new Set(["phonePlaceholder"]);
    for (const key of Object.keys(COPY.en) as (keyof (typeof COPY)["en"])[]) {
      if (SAME_IN_BOTH.has(key)) continue;
      // Compared as TEXT rather than as values: two segment lists are two
      // different objects, so a raw notEqual on the headline would pass even
      // if the Uzbek were a verbatim copy of the English.
      assert.notEqual(
        asText(COPY.uz[key]),
        asText(COPY.en[key]),
        `uz.${key} is word-for-word the English string: "${asText(COPY.en[key])}"`,
      );
    }
  });

  test("a sentence with something filled into it keeps its placeholder in both languages", () => {
    // One sentence on this page still has something substituted into it, and
    // an Uzbek translation that dropped the {telegram} would print the last
    // sentence a stranded student reads with no way to act on it.
    //
    // The others are gone rather than broken. successMentor and
    // successTelegram went when the owner cut the success screen to one
    // sentence; successBody stopped carrying {phone} when he chose not to read
    // the number back; and mentorLine went when he cut "You are booking with
    // <name>." from under the headline, because a student can only get here by
    // pressing that mentor's card.
    const FILLED = {
      successBody: /\{telegram\}/,
    } as const;
    for (const [key, pattern] of Object.entries(FILLED)) {
      for (const locale of LOCALES) {
        assert.match(
          COPY[locale][key as keyof typeof FILLED],
          pattern,
          `${locale}.${key} no longer has anything to fill in`,
        );
      }
    }
  });

  test("fill() puts the value in and leaves nothing behind", () => {
    assert.equal(
      fill("Booking with {mentor}.", { mentor: "Ulug'bek" }),
      "Booking with Ulug'bek.",
    );
    assert.equal(fill("{a} and {a}", { a: "x" }), "x and x");
    // An unknown placeholder is left alone rather than printed as "undefined".
    assert.equal(fill("{who} called", {}), "{who} called");
  });

  test("the headline frames today without inventing a discount", () => {
    // The competitor's page leads with "MEGA CHEGIRMA" and a percentage. A
    // genuine today-only framing is fine; a number is not (see the sweep
    // below), so the headline has to carry the urgency on its own words.
    //
    // The yellow "Today only" pill that used to sit above this line is gone.
    // It repeated what the headline says, and with a yellow word now inside
    // the sentence, keeping it would have put three yellows on a screen
    // CLAUDE.md allows two of - counting the TOP in the header logo.
    for (const locale of LOCALES) {
      assert.ok(
        headlineText(locale).length > 25,
        `${locale} headline is a fragment`,
      );
    }
    assert.match(headlineText("en"), /today/i);
    assert.match(headlineText("uz"), /bugun/i);
  });

  test("each language colours exactly one word yellow and one word blue", () => {
    // The owner asked for this in as many words: "one of them should be yellow
    // and one random that fits the best should be blue you know for our brand
    // resemblance".
    //
    // Pinned PER LANGUAGE because the two sentences do not put the emphasis in
    // the same place - English leans on "Today" and "spot", Uzbek on "Bugungi"
    // and "Joyingizni" - so a translation pass that rewrote one deck and left
    // the tones off would ship a headline with no brand colour in it at all,
    // and nothing else on the page would look wrong.
    for (const locale of LOCALES) {
      for (const key of SEGMENTED) {
        const tones = COPY[locale][key]
          .map((segment) => segment.tone)
          .filter((tone): tone is "yellow" | "blue" => tone !== undefined);
        assert.deepEqual(
          [...tones].sort(),
          ["blue", "yellow"],
          `${locale} ${key} does not carry exactly one yellow word and one blue word`,
        );
        for (const segment of COPY[locale][key]) {
          assert.ok(
            segment.text.length > 0,
            `${locale} ${key} has an empty segment`,
          );
          // A coloured segment has to be the word itself. Gluing the surrounding
          // space into it renders as a stripe of colour running past the word,
          // which is the tell that somebody edited the sentence and not the
          // split.
          if (segment.tone !== undefined) {
            assert.equal(
              segment.text,
              segment.text.trim(),
              `${locale} ${key} colours "${segment.text}" with its surrounding space`,
            );
          }
        }
      }
    }
  });

  test("the submit button names what is being reserved, not 'Submit'", () => {
    // THIS TEST USED TO REQUIRE THE WORD "call" IN THE LABEL, on the ground
    // that a student pressing it has to know a stranger is about to telephone
    // them. The owner shortened the label to "Reserve my spot" deliberately.
    //
    // The thing the old assertion protected did not go with it, so it is still
    // asserted - just where it actually lives now. The phone field's own hint,
    // which sits ABOVE the button, says the mentor rings this number; and the
    // success screen names both the number and the day. A student cannot reach
    // the button without passing the sentence.
    assert.match(COPY.en.submit, /spot|place/i);
    assert.match(COPY.uz.submit, /joy/i);
    for (const locale of LOCALES) {
      assert.doesNotMatch(
        COPY[locale].submit,
        /^(submit|send|yuborish|ok|yes)$/i,
        `${locale} submit is back to a bare verb: "${COPY[locale].submit}"`,
      );
      assert.ok(
        COPY[locale].submit.length > 10,
        `${locale} submit is a one-word label: "${COPY[locale].submit}"`,
      );
    }
    assert.match(
      COPY.en.phoneHint,
      /ring|call/i,
      "nothing warns the student about the call",
    );
    assert.match(
      COPY.uz.phoneHint,
      /qo'ng'iroq/i,
      "nothing warns the student about the call",
    );
  });

  test("success and failure are written sentences that say what happens now", () => {
    for (const locale of LOCALES) {
      for (const key of ["successBody", "failureBody", "busyBody"] as const) {
        const value = COPY[locale][key];
        assert.ok(
          value.length > 60,
          `${locale}.${key} is too short to be an explanation`,
        );
        assert.match(value, /[.!?]/, `${locale}.${key} is not a sentence`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 2 - THE SIX LEVELS
// ---------------------------------------------------------------------------

describe("six English levels, each one a student can recognise themselves in", () => {
  test("the levels offered are exactly the ones the server accepts", () => {
    // LEVEL_ORDER is what the page renders; ENGLISH_LEVELS is the contract the
    // server validates against. If they drift, a student picks a level the
    // server refuses.
    assert.deepEqual([...LEVEL_ORDER], [...ENGLISH_LEVELS]);
    assert.equal(LEVEL_ORDER.length, 6);
  });

  test("every level has a label and a plain description in both languages", () => {
    for (const locale of LOCALES) {
      for (const level of ENGLISH_LEVELS) {
        const entry = LEVEL_COPY[locale][level];
        assert.ok(entry, `${locale} has no copy for ${level}`);
        assert.ok(
          entry.label.trim().length > 0,
          `${locale}.${level} has no label`,
        );
        assert.ok(
          entry.hint.trim().length >= 25,
          `${locale}.${level} has no real description: "${entry.hint}"`,
        );
        assert.match(
          entry.hint,
          /[.!?]/,
          `${locale}.${level}'s description is not a sentence`,
        );
      }
    }
  });

  test("no level is described by a CEFR code", () => {
    // "B1" is a fact about a framework, not about the person reading it.
    for (const locale of LOCALES) {
      for (const level of ENGLISH_LEVELS) {
        const { label, hint } = LEVEL_COPY[locale][level];
        assert.doesNotMatch(
          `${label} ${hint}`,
          /\b[ABC][12]\b/,
          `${locale}.${level} cites CEFR`,
        );
      }
    }
  });

  test("'not sure' is a real answer, not an apology", () => {
    // It is the option a nervous 15-year-old needs most, so it gets a
    // description of its own that says what happens next rather than treating
    // not knowing as a failure to declare.
    for (const locale of LOCALES) {
      const entry = LEVEL_COPY[locale].not_sure;
      assert.ok(
        entry.hint.length >= 25,
        `${locale} not_sure has no description`,
      );
      assert.notEqual(
        entry.hint,
        "",
        "not_sure is offered with nothing said about it",
      );
    }
  });

  test("the six descriptions are six different sentences", () => {
    for (const locale of LOCALES) {
      const hints = ENGLISH_LEVELS.map((l) => LEVEL_COPY[locale][l].hint);
      assert.equal(
        new Set(hints).size,
        hints.length,
        `${locale} repeats a level description`,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// 3 - THE PHONE FIELD
// ---------------------------------------------------------------------------

describe("the phone field starts at +998 and knows when it is finished", () => {
  test("the country code is a constant, not typed into a placeholder", () => {
    assert.equal(PHONE_PREFIX, "+998");
    assert.equal(PHONE_DIGITS, 9);
  });

  test("whatever a student pastes in, only the national digits are kept", () => {
    assert.equal(phoneDigits("90 123 45 67"), "901234567");
    assert.equal(phoneDigits("+998 90 123 45 67"), "901234567");
    assert.equal(phoneDigits("998901234567"), "901234567");
    assert.equal(phoneDigits("(90) 123-45-67"), "901234567");
    // Past nine digits it stops rather than silently keeping a number that
    // cannot be dialled.
    assert.equal(phoneDigits("9012345678901"), "901234567");
    assert.equal(phoneDigits(""), "");
  });

  test("a number is only complete at nine digits", () => {
    assert.equal(isCompletePhone("90123456"), false);
    assert.equal(isCompletePhone("901234567"), true);
    assert.equal(isCompletePhone(""), false);
  });

  test("what is sent to the server carries the country code", () => {
    assert.equal(fullPhone("901234567"), "+998901234567");
  });

  test("it is grouped the way an Uzbek number is read aloud", () => {
    assert.equal(formatPhoneDigits("901234567"), "90 123 45 67");
    assert.equal(formatPhoneDigits("9012"), "90 12");
    assert.equal(formatPhoneDigits(""), "");
  });
});

// ---------------------------------------------------------------------------
// 4 - THE MENTOR CARDS LEAD HERE, CARRYING WHO WAS CHOSEN
// ---------------------------------------------------------------------------

describe("Book a lesson leads to this page and says who was chosen", () => {
  test("the route and the query parameter are named in one place", () => {
    assert.equal(LESSON_SIGNUP_PATH, "/book-a-lesson");
    assert.equal(MENTOR_PARAM, "mentor");
  });

  test("a mentor's href carries their slug, encoded", () => {
    assert.equal(
      bookALessonHref("ulugbek-nishonov"),
      "/book-a-lesson?mentor=ulugbek-nishonov",
    );
    assert.equal(bookALessonHref("a b&c"), "/book-a-lesson?mentor=a%20b%26c");
  });

  test("with no mentor it is the bare page", () => {
    assert.equal(bookALessonHref(), "/book-a-lesson");
    assert.equal(bookALessonHref(""), "/book-a-lesson");
  });

  test("the teacher card's button points at this page, not at Telegram", () => {
    const src = teachers();
    const link =
      /<(?:a|Link)\b[\s\S]*?bookALessonHref[\s\S]*?<\/(?:a|Link)>/.exec(src);
    assert.ok(link, "the booking button no longer links to the signup page");
    assert.match(
      link[0],
      /bookALessonHref\(teacher\.id\)/,
      "the chosen teacher is not carried",
    );
    // CLAUDE.md rule 6.
    assert.match(
      link[0],
      /min-h-1[1-9]\b/,
      "the booking button lost its 44px touch target",
    );
    assert.doesNotMatch(
      src,
      /buildTelegramLink\(teacherBookingMessage/,
      "a teacher card still sends the student to Telegram instead of the booking page",
    );
  });

  test("the page only greets a mentor it can actually find", () => {
    // ?mentor=<anything> is attacker-controlled text. Echoing it into the page
    // would let a link say "You are booking with " and anything at all, so the
    // slug is looked up in the published teacher list and dropped if it is not
    // there.
    const src = page();
    assert.match(
      src,
      /getSiteContent\(\)/,
      "the page no longer reads the teacher list",
    );
    assert.match(
      src,
      /teachers\.items\.find\(/,
      "the mentor slug is not checked against the published teachers",
    );
  });
});

// ---------------------------------------------------------------------------
// 5 - THE FORM ITSELF
// ---------------------------------------------------------------------------

describe("switching language does not wipe what has been typed", () => {
  const src = form();

  test("the locale is its own piece of state, beside the answers", () => {
    assert.match(
      src,
      /useState<Locale>\(startIn\)/,
      "the locale is not React state",
    );
  });

  test("it starts in English, and in Uzbek only from the Uzbek page for parents", () => {
    // A parent who read /uz and pressed "Darsga yozilish" used to land on a form
    // in English. The language is looked up in the list of the two, so nothing
    // else in the link does anything.
    assert.match(page(), /LOCALES\.find\(\(locale\) => locale === params\[LANGUAGE_PARAM\]\) \?\? DEFAULT_LOCALE/);
    assert.equal(LESSON_SIGNUP_IN_UZBEK, "/book-a-lesson?lang=uz");
    const uz = read("src/app/uz/page.tsx");
    assert.equal((uz.match(/href=\{LESSON_SIGNUP_IN_UZBEK\}/g) ?? []).length, 2);
    assert.doesNotMatch(uz, /bookALessonHref|LESSON_SIGNUP_PATH/, "a button on /uz opens the form in English");
  });

  test("the menu switches with the form, and has no second switch that leaves the page", () => {
    assert.match(src, /<LandingNav language=\{locale\} \/>/);
    assert.doesNotMatch(page(), /LandingNav/, "the page draws a second menu of its own");
    const nav = stripComments(read("src/components/landing/LandingNav.tsx"));
    // Its link to the other language, on a computer and in the phone's menu.
    assert.equal((nav.match(/\{!language && \(\s*<Link\s+href=\{words\.other\.href\}/g) ?? []).length, 2);
    assert.equal((nav.match(/href=\{words\.other\.href\}/g) ?? []).length, 2);
  });

  test("nothing on this page is keyed on the locale", () => {
    // A `key={locale}` anywhere above the fields would remount them on every
    // switch, which unmounts the inputs and throws away their values. This is
    // the single line that would silently undo the whole guarantee.
    assert.doesNotMatch(
      src,
      /key=\{\s*locale\b/,
      "something remounts when the language changes",
    );
  });

  test("every field is controlled by state that the switch never touches", () => {
    // An uncontrolled input keeps its value in the DOM node, which survives a
    // re-render but not a remount - so "controlled by this component's own
    // state" is the property that makes the guarantee hold. The phone box
    // displays a grouped form of what it stores, hence the loose match.
    for (const [field, state] of [
      ["full name", "fullName"],
      ["phone", "digits"],
      ["telegram", "telegram"],
    ] as const) {
      assert.match(
        src,
        new RegExp(`value=\\{[^}]*\\b${state}\\b[^}]*\\}`),
        `the ${field} input is not controlled by this component's state`,
      );
    }
    // The language buttons set the locale and nothing else. If a future edit
    // adds a reset in here, this fails.
    const switcher = /function switchLanguage[\s\S]*?\n  \}/.exec(src);
    assert.ok(switcher, "there is no single place the language is switched");
    assert.doesNotMatch(
      switcher[0],
      /set(?:FullName|Digits|Telegram|Level)\(/,
      "switching the language clears a field",
    );
  });
});

describe("a press on the button always shows something", () => {
  const src = form();

  test("an answer that is missing gets the words and the focus", () => {
    // On a phone the button is at the end of the form and the empty field can
    // be off the screen above it: without the focus the press did nothing the
    // student could see.
    const handler = /async function handleSubmit[\s\S]*?\n  \}/.exec(src);
    assert.ok(handler, "the submit handler has gone");
    assert.match(
      handler[0],
      /flushSync\(\(\) => setAskedFor\(missing\)\);\s*document\.getElementById\(`lesson-\$\{missing\}`\)\?\.focus\(\)/,
    );
    // Every answer it can ask for is a field with that id, and has its red words.
    const names = [...src.matchAll(/\? "(\w+)"/g)].map((m) => m[1]);
    for (const field of ["name", "phone", "level"]) {
      assert.ok(names.includes(field), `the form no longer asks for "${field}"`);
      assert.match(src, new RegExp(`id="lesson-${field}"`));
      assert.match(src, new RegExp(`id="lesson-${field}-error"`));
      assert.match(src, new RegExp(`aria-invalid=\\{wrong === "${field}"\\}`));
    }
  });

  test("the message that the form was sent takes the focus", () => {
    assert.match(src, /if \(status === "done"\) sent\.current\?\.focus\(\)/);
    assert.match(src, /ref=\{sent\}\s+tabIndex=\{-1\}/);
  });
});

describe("a press the server would refuse never gets as far as the server", () => {
  // The server's refusal has no words of its own, so the page says "it is
  // almost always the connection". A student whose NAME or NUMBER was refused
  // read that, and pressed the button again and again.
  const src = form();

  test("the page and the server agree about every name", () => {
    for (const name of ["", " ", "A", "12345678", "!!!!", "Dilnoza", "Al", "G'ulom O'rinov", "Шахзод Каримов", "Ali 2"]) {
      assert.equal(isName(name), cleanFullName(name).ok, `they do not agree about "${name}"`);
    }
    assert.ok(cleanFullName("a".repeat(MAX_NAME_CHARS)).ok);
    assert.equal(cleanFullName("a".repeat(MAX_NAME_CHARS + 1)).ok, false);
    assert.match(src, /maxLength=\{MAX_NAME_CHARS\}/, "a longer name can be typed than the server takes");
  });

  test("and about every number, whatever its first two digits", () => {
    let real = 0;
    for (let code = 0; code < 100; code += 1) {
      const digits = `${String(code).padStart(2, "0")}1234567`;
      const ok = isCompletePhone(digits) && hasRealCode(digits);
      assert.equal(ok, cleanPhone(fullPhone(digits)).ok, `they do not agree about ${digits}`);
      if (ok) real += 1;
    }
    assert.ok(real > 20 && real < 60, `${real} codes are real: one side has lost its list`);
  });

  test("so the form asks for both at their own boxes, before it sends", () => {
    const missing = /const missing =([\s\S]*?);/.exec(src)?.[1] ?? "";
    assert.match(missing, /!isName\(fullName\)\s*\? "name"/);
    assert.match(missing, /!isCompletePhone\(digits\) \|\| !hasRealCode\(digits\)\s*\? "phone"/);
    // Nine digits are there: "not a full number yet" would be untrue.
    assert.match(src, /isCompletePhone\(digits\) \? copy\.phoneCodeError : copy\.phoneError/);
    assert.match(COPY.en.phoneCodeError, /first two digits after \+998/);
  });

  test("words that are no Telegram username are named under the box, and hold nothing up", () => {
    for (const typed of ["Aziza Karimova", "+998 90 123 45 67", "yo'q", "aziza.k", "Азиза", "https://t.me/+998901234567"]) {
      assert.ok(cannotBeTelegram(typed), `nothing is said about "${typed}"`);
      assert.equal(cleanTelegram(typed).ok, false);
    }
    // A real one is left alone, and so is one that is still being typed.
    for (const typed of ["", "@", "@az", "@aziza_k", "aziza_k", "t.me/aziza_k", "https://t.me/aziza_k"]) {
      assert.equal(cannotBeTelegram(typed), false, `"${typed}" is called wrong`);
    }
    assert.match(src, /\{cannotBeTelegram\(telegram\) \? copy\.telegramNote : copy\.telegramHint\}/);
    assert.doesNotMatch(/const missing =([\s\S]*?);/.exec(src)?.[1] ?? "", /telegram/i);
  });
});

describe("a full minute is not called a bad connection", () => {
  test("the page says that many people are booking, and when to press again", () => {
    assert.match(COPY.en.busyBody, /^Many people are booking right now\. Please try again in a minute\./);
    for (const locale of LOCALES) {
      assert.doesNotMatch(COPY[locale].busyBody, /connection|aloqa/i, `${locale} still blames the connection`);
    }
  });

  test("and only when the server says so", () => {
    const src = form();
    assert.match(src, /setBusy\(result\.busy === true\)/);
    assert.match(src, /\{busy \? copy\.busyBody : /);
    // A second press starts clean, and so does a request that never arrived.
    const handler = /async function handleSubmit[\s\S]*?\n  \}/.exec(src)?.[0] ?? "";
    assert.equal((handler.match(/setBusy\(false\)/g) ?? []).length, 1);
    assert.ok(handler.indexOf("setBusy(false)") < handler.indexOf("await "));
  });
});

describe("the form is honest about what is required", () => {
  const src = form();

  test("Telegram is optional, and visibly so", () => {
    const field = /id="lesson-telegram"[\s\S]*?\/>/.exec(src);
    assert.ok(field, "the Telegram field has gone");
    assert.doesNotMatch(
      field[0],
      /\brequired\b/,
      "Telegram has become mandatory",
    );
    assert.match(
      src,
      /telegramOptional/,
      "nothing on screen says Telegram is optional",
    );
    for (const locale of LOCALES) {
      assert.ok(COPY[locale].telegramOptional.trim().length > 0);
    }
  });

  test("the six levels are rendered from the shared list, not typed in again", () => {
    assert.match(
      src,
      /LEVEL_ORDER\.map\(/,
      "the levels are no longer read from one list",
    );
    assert.match(
      src,
      /LEVEL_COPY\[locale\]/,
      "the level descriptions are not localised",
    );
  });

  test("every control clears 44px", () => {
    // CLAUDE.md rule 6, on a page whose whole job is being filled in on a
    // phone. Every control is looked at, not a few of them: the four fields
    // share one set of names, and each button carries a height of its own.
    assert.match(src, /const FIELD =\s*"min-h-11 w-full /);
    const fields = [...src.matchAll(/<(?:input|select)\b[\s\S]*?className=(\S+)/g)];
    assert.equal(fields.length, 4);
    for (const [, names] of fields) assert.match(names, /^\{`?\$?\{?FIELD/);
    const buttons = [...src.matchAll(/<button\b[\s\S]*?className="([^"]*)"/g)];
    assert.equal(buttons.length, 2);
    for (const [, names] of buttons) assert.match(names, /\bmin-h-1[1-4]\b/);
  });

  test("the press is answered before the network is", () => {
    // The repo-wide rule tests/button-responsiveness.test.ts enforces, pinned
    // here too because this is the one button on the page and the audience is
    // on slow mobile data: the screen must change in the same frame as the
    // tap.
    const handler = /async function handleSubmit[\s\S]*?\n  \}/.exec(src);
    assert.ok(handler, "the submit handler has gone");
    const sending = handler[0].indexOf('setStatus("sending")');
    const awaited = handler[0].indexOf("await ");
    assert.notEqual(
      sending,
      -1,
      "nothing on screen says the form is being sent",
    );
    assert.ok(
      sending < awaited,
      "the button waits for the server before it answers the press",
    );
  });
});

describe("nothing here pressures a teenager with a number nobody can check", () => {
  test("no percentage, no student count, no fabricated discount", () => {
    // The competitor's page carries "91.1% o'quvchilar tanladi" and a discount
    // pill. CLAUDE.md: never hardcode student statistics in the UI.
    for (const [name, src] of [
      [
        "the copy deck",
        stripComments(read("src/lib/lesson-signup-content.ts")),
      ],
      ["the form", form()],
      ["the page", page()],
    ] as const) {
      assert.doesNotMatch(src, /\d[\d.,]*\s*%/, `${name} prints a percentage`);
      assert.doesNotMatch(
        src,
        /\b\d[\d\s.,]*\+?\s*(?:students|o'quvchi)/i,
        `${name} counts students`,
      );
      assert.doesNotMatch(
        src,
        /91\.1/,
        `${name} has copied the competitor's number`,
      );
    }
  });

  test("the copy deck holds no raw hex colours, and neither does the screen", () => {
    // CLAUDE.md: design tokens, never raw hex in components.
    for (const [name, src] of [
      [
        "the copy deck",
        stripComments(read("src/lib/lesson-signup-content.ts")),
      ],
      ["the form", form()],
      ["the page", page()],
    ] as const) {
      assert.doesNotMatch(
        src,
        /#[0-9a-fA-F]{6}\b/,
        `${name} uses a raw hex colour`,
      );
    }
  });
});

describe("the page is wired up the way every other public page is", () => {
  test("it names its own canonical and carries its own og:image", () => {
    // Next does not deep-merge openGraph between a layout and a page, so a
    // page-level block without an images entry ships no og:image at all - the
    // regression tests/seo-og.test.ts was written for.
    const src = page();
    assert.match(src, /canonical:\s*"\/book-a-lesson"/);
    assert.match(src, /images:\s*\[/);
  });

  test("the language the panel is in is announced to a screen reader", () => {
    // Half this page is Uzbek inside a document whose <html lang> is "en".
    assert.match(
      form(),
      /lang=\{locale\}/,
      "the switched language is not exposed as lang=",
    );
  });

  test("the form is a client component and takes only the action from the server module", () => {
    const src = read(FORM);
    assert.match(src, /^"use client";/, "the form is not a client component");
    // tests/server-only-boundary.test.ts states the rule in full: Next can
    // replace a "use server" export with an RPC stub in the client bundle, but
    // not an ordinary value, so taking anything else out of that module would
    // ship it - and behind it sit the service-role Supabase key and Clerk's
    // server auth. The level list lives in the copy deck for this reason.
    const imports = [
      ...src.matchAll(
        /import\s+(type\s+)?\{([^}]*)\}\s+from\s+"@\/lib\/lesson-signups"/g,
      ),
    ];
    assert.ok(imports.length > 0, "the form no longer calls the signup action");
    for (const m of imports) {
      if (m[1]) continue; // import type { ... } is erased by the compiler
      const names = m[2]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      assert.deepEqual(
        names.filter((n) => !/^type\s/.test(n)),
        ["submitLessonSignup"],
        "a plain value is being taken out of the signup module",
      );
    }
  });
});
