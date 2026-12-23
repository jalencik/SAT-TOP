// Everything the book-a-lesson page says, in both languages, plus the small
// amount of arithmetic behind its phone field and its links.
//
// WHY THE WORDS LIVE HERE AND NOT IN THE COMPONENT.
//
// Three reasons, in the order they matter.
//
//   1. src/lib/lesson-signups.ts - the module holding the server action -
//      reaches Supabase and Clerk, so it is a server-only module. A client
//      component may take a "use server" function out of such a module and
//      nothing else: Next replaces an action with an RPC stub in the browser
//      bundle, but an ordinary exported value drags the whole module in, and
//      behind that one sit the service-role key and Clerk's server auth.
//      tests/server-only-boundary.test.ts states the rule and names
//      src/lib/past-paper-subject.ts as the precedent for this file.
//   2. A page component cannot be imported under --conditions=react-server,
//      which is how this repo's tests run, so copy that lives inside one can
//      only ever be grepped. Here it is real data, and
//      tests/lesson-signup.test.ts walks it: every key present in both decks,
//      no Uzbek string still sitting at its English original, every level
//      carrying a description a 15-year-old can recognise themselves in.
//   3. It is one file to open when a word is wrong, which is the whole of
//      CLAUDE.md's "one place to look when it breaks".
//
// NO LIBRARY. The app's dependency list is fixed (CLAUDE.md: "no new npm
// packages"), and an i18n runtime would be the wrong shape regardless: this
// is one page, two languages, no pluralisation and no dates to format. What a
// library would buy is lazy-loading a locale, and both decks together are
// smaller than a single photograph on the page they sit under.
//
// THE COPY DECK IS A TYPE, NOT A BAG. LessonSignupCopy below lists every
// string the page can print, and COPY is a Record over both locales - so a
// sentence added in English and forgotten in Uzbek is a typecheck failure
// before it is ever a test failure. What the compiler cannot see is an Uzbek
// value that is still the English sentence; that is what the test is for.

import type { EnglishLevel } from "@/lib/lesson-signups";

export const LOCALES = ["en", "uz"] as const;
export type Locale = (typeof LOCALES)[number];

// The owner: "it should be in english default, and it should be able to be
// switched between uzbek and english". English is what an unswitched visitor
// sees; the toggle is the first control on the page.
export const DEFAULT_LOCALE: Locale = "en";

export function otherLocale(locale: Locale): Locale {
  return locale === "en" ? "uz" : "en";
}

/**
 * Put values into a copy string's {placeholders}.
 *
 * An unknown placeholder is left exactly as it is rather than printed as
 * "undefined" - if a translation ever names something the caller does not
 * supply, the page shows a token somebody will notice instead of a sentence
 * about nobody.
 */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (token, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : token,
  );
}

// ---------------------------------------------------------------------------
// The route, and the mentor it carries
// ---------------------------------------------------------------------------

export const LESSON_SIGNUP_PATH = "/book-a-lesson";
export const MENTOR_PARAM = "mentor";
export const LANGUAGE_PARAM = "lang";

/**
 * Where a mentor's "Book a lesson" button goes.
 *
 * The slug travels in the query string rather than the path so the page is one
 * route with one set of metadata, and so a link with an unknown or deleted
 * mentor still lands on a working form. The page looks the slug up in the
 * published teacher list and ignores anything it cannot find - see the note
 * there about why it never echoes the parameter back.
 */
export function bookALessonHref(mentorSlug?: string): string {
  if (!mentorSlug) return LESSON_SIGNUP_PATH;
  return `${LESSON_SIGNUP_PATH}?${MENTOR_PARAM}=${encodeURIComponent(mentorSlug)}`;
}

/** The same page, opened in Uzbek: for the buttons on the Uzbek page for parents. */
export const LESSON_SIGNUP_IN_UZBEK = `${LESSON_SIGNUP_PATH}?${LANGUAGE_PARAM}=uz`;

// The message the Telegram escape hatch opens with when the student did not
// come from a particular mentor's card. When they did, the page uses
// teacherBookingMessage() from src/lib/landing-data.ts instead, so the person
// reading that inbox gets the mentor's name either way.
//
// Uzbek in both languages, deliberately, and for the reason landing-data.ts
// gives about its own templates: this string is read by whoever is watching
// the SAT TOP inbox, not by the student who sent it.
export const TELEGRAM_FALLBACK_MESSAGE = "Salom! SAT TOP'da darsga yozilmoqchiman.";

// ---------------------------------------------------------------------------
// The name and the Telegram name
// ---------------------------------------------------------------------------

export const MAX_NAME_CHARS = 80;

/**
 * Is this a name the server will take?
 *
 * The server's refusal has no words of its own (see lesson-signups-action.ts),
 * so the page asks the same first, while it can still say which box it is.
 * tests/lesson-signup.test.ts keeps the two answers equal.
 */
export function isName(typed: string): boolean {
  return typed.trim().length >= 2 && /\p{L}/u.test(typed);
}

/**
 * Is this something Telegram would never give out as a username? A space, a
 * dot or a "+" is enough. It stops nothing: the page says it under the box, and
 * the mentor calls instead. A name that is only too short is not judged,
 * because the student may still be typing it.
 */
export function cannotBeTelegram(typed: string): boolean {
  const name = typed.trim().replace(/^(?:https?:\/\/)?(?:t|telegram)\.me\//i, "").replace(/^@/, "");
  return !/^[A-Za-z0-9_]{0,32}$/.test(name);
}

// ---------------------------------------------------------------------------
// The phone field
// ---------------------------------------------------------------------------

// Every number this form will ever take is Uzbek, so the country code is
// printed beside the box rather than typed into it - the student enters the
// nine national digits and cannot delete, mistype or duplicate the +998.
export const PHONE_PREFIX = "+998";
export const PHONE_DIGITS = 9;

/**
 * The national digits of whatever was typed or pasted.
 *
 * Students paste from Telegram contact cards, so the input has to survive
 * "+998 90 123 45 67", "998901234567", "(90) 123-45-67" and a stray trailing
 * digit alike. Punctuation goes, a leading country code goes, and the result
 * stops at nine - past that it is not a longer number, it is a typo, and
 * silently keeping it would send something undialable to the server.
 */
export function phoneDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("998") && digits.length > PHONE_DIGITS) digits = digits.slice(3);
  return digits.slice(0, PHONE_DIGITS);
}

/** "901234567" -> "90 123 45 67", the way the number is read aloud here. */
export function formatPhoneDigits(digits: string): string {
  const d = phoneDigits(digits);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
}

/**
 * Is this a full number?
 *
 * Checked as it is typed so the student gets an instant, honest answer instead
 * of a round trip. It is a courtesy and never a guarantee: the server action
 * is a public endpoint and validates everything again.
 */
export function isCompletePhone(digits: string): boolean {
  return phoneDigits(digits).length === PHONE_DIGITS;
}

// Every two-digit code a real number in Uzbekistan can begin with: the mobile
// operators first, then the regional codes, which are still a way to reach a
// family. Deliberately generous - refusing a real student's real number is a
// lost customer, while accepting an invented one costs the owner one wasted
// call - but not so generous as to accept "00" or "11", which are nobody.
//
// The server reads this same list (cleanPhone in src/lib/lesson-signups.ts), so
// the page can say what is wrong before the server refuses it without a word.
const UZBEK_CODES = new Set([
  // mobile
  "20", "33", "50", "55", "77", "88", "90", "91", "93", "94", "95", "97", "98", "99",
  // regional
  "61", "62", "63", "64", "65", "66", "67", "69",
  "70", "71", "72", "73", "74", "75", "76", "78", "79",
]);

/** Do these nine digits begin with a code somebody can be reached on? */
export function hasRealCode(digits: string): boolean {
  return UZBEK_CODES.has(digits.slice(0, 2));
}

/** What actually goes to the server. */
export function fullPhone(digits: string): string {
  return `${PHONE_PREFIX}${phoneDigits(digits)}`;
}

// ---------------------------------------------------------------------------
// The six levels
// ---------------------------------------------------------------------------

// The order they are offered in, easiest first. Pinned equal to ENGLISH_LEVELS
// by tests/lesson-signup.test.ts, because the page rendering an option the
// server refuses is a student filling in a form that cannot be submitted.
export const LEVEL_ORDER: readonly EnglishLevel[] = [
  "beginner",
  "elementary",
  "intermediate",
  "upper_intermediate",
  "advanced",
  "not_sure",
];

export type LevelCopy = { label: string; hint: string };

// EVERY LEVEL IS DESCRIBED BY SOMETHING THE STUDENT CAN CHECK AGAINST
// THEMSELVES. "B1" is a fact about a framework in Strasbourg; a 15-year-old in
// Namangan cannot place themselves on it, and guessing wrong here sends them
// into a lesson pitched at somebody else. So each line is a thing they either
// can or cannot do, written in the first person.
//
// "not_sure" is the option that matters most and it is deliberately not an
// apology. Most of this audience has never sat a placement test; making that
// the one choice with no description would tell them it was the wrong answer.
export const LEVEL_COPY: Record<Locale, Record<EnglishLevel, LevelCopy>> = {
  en: {
    beginner: {
      label: "Beginner",
      hint: "I know some words, but I cannot put a sentence together yet.",
    },
    elementary: {
      label: "Elementary",
      hint: "I can say and understand simple everyday things, slowly.",
    },
    intermediate: {
      label: "Intermediate",
      hint: "I can hold a normal conversation and read a short text without a dictionary.",
    },
    upper_intermediate: {
      label: "Upper-intermediate",
      hint: "I read and write comfortably; long, dense passages are where I slow down.",
    },
    advanced: {
      label: "Advanced",
      hint: "English is not the hard part for me. The exam itself is.",
    },
    not_sure: {
      label: "I am not sure",
      hint: "Nobody has ever measured it. The mentor will work it out with me on the call.",
    },
  },
  uz: {
    beginner: {
      label: "Boshlang'ich",
      hint: "Ayrim so'zlarni bilaman, lekin hali gap tuza olmayman.",
    },
    elementary: {
      label: "Elementar",
      hint: "Kundalik oddiy narsalarni sekin bo'lsa ham aytaman va tushunaman.",
    },
    intermediate: {
      label: "O'rta",
      hint: "Oddiy suhbatni olib bora olaman, qisqa matnni lug'atsiz o'qiyman.",
    },
    upper_intermediate: {
      label: "O'rtadan yuqori",
      hint: "Bemalol o'qiyman va yozaman; uzun, og'ir matnlarda sekinlashaman.",
    },
    advanced: {
      label: "Yuqori",
      hint: "Men uchun qiyini ingliz tili emas, imtihonning o'zi.",
    },
    not_sure: {
      label: "Bilmayman",
      hint: "Hech kim o'lchab ko'rmagan. Mentor qo'ng'iroq paytida o'zi aniqlaydi.",
    },
  },
};

// ---------------------------------------------------------------------------
// The page's words
// ---------------------------------------------------------------------------

// THE HEADLINE IS WRITTEN AS SEGMENTS rather than as one sentence with two
// words picked out of it afterwards. The owner asked for one word in brand
// yellow and one in brand blue, and which word carries that emphasis is a
// decision about a particular language: "Today" and "Bugungi" do not sit in
// the same place in their sentences, and a renderer that went looking for a
// word would quietly stop colouring anything the moment somebody reworded the
// line. So each language names its own two words, and an untoned segment is
// the default.
export type HeadlineSegment = { text: string; tone?: "yellow" | "blue" };

export type LessonSignupCopy = {
  /** What this language calls itself, on its own button in the toggle. */
  languageName: string;
  languageGroupLabel: string;

  /** On the mountain behind the form: beside the climber, and beside the flag. */
  climber: string;
  flag: string;

  /** One sentence, with the two brand-coloured words named by this language. */
  headline: readonly HeadlineSegment[];

  nameLabel: string;
  namePlaceholder: string;
  nameError: string;

  phoneLabel: string;
  phoneHint: string;
  phonePlaceholder: string;
  phoneError: string;
  /** Nine digits are there, but no number here begins like that. */
  phoneCodeError: string;

  telegramLabel: string;
  telegramOptional: string;
  telegramPlaceholder: string;
  telegramHint: string;
  /** In place of the hint, when what is typed is not a username. */
  telegramNote: string;

  levelLegend: string;
  /** The unchosen first row of the dropdown. */
  levelPlaceholder: string;
  levelError: string;

  submit: string;
  submitting: string;

  /** Two brand-coloured words, same shape and same reason as the headline. */
  successTitle: readonly HeadlineSegment[];
  /** Holds one {telegram}, which renders as a link to the admin account. */
  successBody: string;

  failureTitle: string;
  failureBody: string;
  /** In place of failureBody, when too many people pressed at once. */
  busyBody: string;
  failureTelegramCta: string;
};

// THE TODAY-ONLY FRAMING IS REAL AND THE NUMBERS ARE ABSENT, WHICH IS THE
// WHOLE DIFFERENCE BETWEEN THIS PAGE AND THE ONE IT IS MODELLED ON.
//
// The competitor's page leads with a "MEGA CHEGIRMA" pill and, under its tier
// buttons, "91.1% o'quvchilar tanladi". Nobody can check that figure, it is
// aimed at teenagers, and CLAUDE.md forbids hardcoded student statistics in
// the UI outright. Saying that the offer is open today is a fact about an
// offer the owner controls; saying that 91.1 per cent of students chose
// something is a claim about people. The first stays - it is the opening half
// of the headline now rather than a pill above it - and the second never
// appears. tests/lesson-signup.test.ts sweeps this file for percentages and
// student counts so it cannot creep back in.
//
// THE PILL IS GONE ON PURPOSE. It said "Today only" directly above a headline
// that now reads "Special Offer For Today", and it was drawn in yellow. With
// the headline carrying a yellow word, keeping the pill would have put three
// yellows on one screen once the logo in the header is counted, and CLAUDE.md
// caps it at two. Of the three the pill was the one that said nothing new.
//
// THE PAGE DOES NOT NAME THE MENTOR BACK AT THE STUDENT. It used to open with
// "You are booking with <name>." directly under the headline, and the owner cut
// it: "remove this bullshit from all of the teachers man it is not necessary it
// is located over there". He is right - the only way to reach this page with a
// mentor attached is to have just pressed that mentor's own card, so the
// sentence told a student something they had done ten seconds earlier.
//
// The mentor is STILL RECORDED. ?mentor=<slug> is still read, still submitted
// and still stored in lesson_signups.mentor_slug, so the admin screen shows who
// was asked for. Only the line that repeated it back is gone.
//
// THE SUCCESS SCREEN SAYS ONE THING. It used to say three: the number read
// back, which mentor would ring, and that Telegram came first. The owner cut it
// to a single sentence and was asked directly whether to keep the read-back of
// the number - a mistyped digit is the one failure a student can neither see
// nor recover from - and chose the short version knowingly. So the sentence
// that remains is the escape hatch, and the handle in it is a link rather than
// something to copy out by hand on a phone.
//
// THE UZBEK IS WRITTEN, NOT TRANSLATED. It follows the voice already on
// /sat-mavzulari and /sat-imtihon-sanalari - Latin script, the apostrophe
// forms this site uses for o' and g', plain sentences, no officialese - and it
// says the same things rather than the same words.
export const COPY: Record<Locale, LessonSignupCopy> = {
  en: {
    languageName: "English",
    languageGroupLabel: "Language",
    climber: "You, today",
    flag: "Your target score",

    headline: [
      { text: "Special Offer For " },
      { text: "Today", tone: "yellow" },
      { text: ". Reserve your " },
      { text: "spot", tone: "blue" },
      { text: " right now" },
    ],
    nameLabel: "Your name",
    namePlaceholder: "First name and surname",
    nameError: "We need a name to put beside your number.",

    phoneLabel: "Phone number",
    phoneHint: "This is the number the mentor rings, so check it twice.",
    phonePlaceholder: "90 123 45 67",
    phoneError: "That is not a full number yet. Nine digits after +998.",
    phoneCodeError:
      "We do not know the code at the start of this number. Please check the first two digits after +998.",

    telegramLabel: "Telegram username",
    telegramOptional: "optional",
    telegramPlaceholder: "@yourname",
    telegramHint:
      "If you leave it, the mentor writes to you there before ringing. Some people would much rather read than pick up.",
    telegramNote: "This is not a Telegram username, so the mentor will call your phone.",

    levelLegend: "What is your English level?",
    levelPlaceholder: "Choose your level",
    levelError: "Choose the level closest to you. “I am not sure” counts.",

    submit: "Reserve my spot",
    submitting: "Sending…",

    successTitle: [
      { text: "Your " },
      { text: "spot", tone: "blue" },
      { text: " is " },
      { text: "reserved", tone: "yellow" },
      { text: "." },
    ],
    successBody:
      "If nobody has reached out to you within 72 hours, please contact us through {telegram} on Telegram.",

    failureTitle: "That did not send.",
    failureBody:
      "It is almost always the connection rather than anything you typed. Everything you filled in is still on the screen, so press the button again in a moment.",
    busyBody:
      "Many people are booking right now. Please try again in a minute. Everything you filled in is still on the screen.",
    failureTelegramCta: "Or write to us on Telegram",
  },
  uz: {
    languageName: "O'zbekcha",
    languageGroupLabel: "Til",
    climber: "Siz, bugun",
    flag: "Maqsaddagi ball",

    headline: [
      { text: "Bugungi", tone: "yellow" },
      { text: " maxsus taklif. " },
      { text: "Joyingizni", tone: "blue" },
      { text: " hoziroq band qiling" },
    ],
    nameLabel: "Ismingiz",
    namePlaceholder: "Ism va familiya",
    nameError: "Raqamingiz yonida turadigan ism kerak.",

    phoneLabel: "Telefon raqam",
    phoneHint: "Mentor shu raqamga qo'ng'iroq qiladi, shuning uchun ikki marta tekshiring.",
    phonePlaceholder: "90 123 45 67",
    phoneError: "Bu hali to'liq raqam emas. +998 dan keyin to'qqizta raqam bo'lishi kerak.",
    phoneCodeError:
      "Raqam boshidagi kod bizga tanish emas. Iltimos, +998 dan keyingi ikkita raqamni tekshiring.",

    telegramLabel: "Telegram nomingiz",
    telegramOptional: "ixtiyoriy",
    telegramPlaceholder: "@nomingiz",
    telegramHint:
      "Agar yozib qo'ysangiz, mentor qo'ng'iroqdan oldin Telegramda yozadi. Ba'zilar gaplashgandan ko'ra yozishmani afzal ko'radi.",
    telegramNote: "Bu Telegram username emas, shuning uchun mentor telefoningizga qo'ng'iroq qiladi.",

    levelLegend: "Ingliz tilingiz qay darajada?",
    levelPlaceholder: "Darajangizni tanlang",
    levelError: "O'zingizga eng mos darajani tanlang. “Bilmayman” ham javob.",

    submit: "Joyimni band qilaman",
    submitting: "Yuborilmoqda…",

    successTitle: [
      { text: "Joyingiz", tone: "blue" },
      { text: " " },
      { text: "band qilindi", tone: "yellow" },
      { text: "." },
    ],
    successBody:
      "Agar 72 soat ichida hech kim bog'lanmasa, bizga Telegramda {telegram} orqali yozing.",

    failureTitle: "Yuborilmadi.",
    failureBody:
      "Deyarli har doim sabab aloqada bo'ladi, siz yozgan narsada emas. Siz to'ldirgan hamma narsa ekranda turibdi, shuning uchun bir ozdan keyin tugmani yana bosing.",
    busyBody:
      "Hozir juda ko'p odam yozilyapti. Iltimos, bir daqiqadan keyin tugmani yana bosing. Siz to'ldirgan hamma narsa ekranda turibdi.",
    failureTelegramCta: "Yoki bizga Telegramda yozing",
  },
};
