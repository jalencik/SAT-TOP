"use client";

import { useState, type FormEvent } from "react";
import { buildTelegramLink, teacherBookingMessage } from "@/lib/landing-data";
import { submitLessonSignup, type EnglishLevel } from "@/lib/lesson-signups";
import {
  COPY,
  DEFAULT_LOCALE,
  LEVEL_COPY,
  LEVEL_ORDER,
  PHONE_PREFIX,
  TELEGRAM_FALLBACK_MESSAGE,
  fill,
  formatPhoneDigits,
  fullPhone,
  isCompletePhone,
  otherLocale,
  phoneDigits,
  type Locale,
} from "@/lib/lesson-signup-content";

// THE BOOKING PANEL. Everything on /book-a-lesson that a student touches.
//
// WHY THE WHOLE PANEL IS ONE CLIENT COMPONENT rather than a server-rendered
// headline with a client form under it. The language toggle has to repaint the
// pill, the headline, the subhead, the labels, the six level descriptions and
// the success message together - they are one page in one language, and a
// half-switched page is worse than an untranslated one. Splitting the panel
// would mean either passing the locale up to a server component (a navigation,
// which throws away the form) or keeping two copies of the state.
//
// WHICH IS ALSO THE ANSWER TO "DOES SWITCHING LANGUAGE WIPE WHAT I TYPED".
// It cannot, and the reason is structural rather than careful: `locale` is one
// piece of state and the four answers are four others, all in this one
// component, and every field is controlled by its own state. Re-rendering in
// another language re-reads the same strings out of the same state. Nothing
// remounts, because nothing here is keyed on the locale - that one line is the
// only way to break this, so tests/lesson-signup.test.ts asserts it is absent.
//
// THE ALTERNATIVE WE DID NOT BUILD was /uz/book-a-lesson beside
// /book-a-lesson. Two routes is the better answer for a site that is bilingual
// everywhere, because then Google indexes both and a student can share the
// Uzbek link. It is the wrong answer for one page, because switching language
// is then a navigation - and a navigation in the middle of a form is exactly
// the thing the owner's audience cannot afford on a slow connection, quite
// apart from emptying the fields. If the rest of the site ever goes bilingual,
// this decision is worth revisiting as a whole rather than per page.

export function LessonSignupForm({
  mentorSlug,
  mentorName,
}: {
  mentorSlug: string;
  mentorName: string;
}) {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);

  const [fullName, setFullName] = useState("");
  const [digits, setDigits] = useState("");
  const [telegram, setTelegram] = useState("");
  const [level, setLevel] = useState<EnglishLevel | "">("");

  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [fieldError, setFieldError] = useState<"name" | "phone" | "level" | "">("");
  // A sentence the server chose to show, when it has one. Empty means "no
  // sentence of mine" and the written failure copy below is used instead -
  // never a raw exception message, which in a production build is React's
  // masked paragraph and on a dropped mobile connection is "Failed to fetch".
  const [serverError, setServerError] = useState("");

  const copy = COPY[locale];
  const other = COPY[otherLocale(locale)];

  // THE ONLY PLACE THE LANGUAGE CHANGES. It sets the locale and touches
  // nothing else, which is the guarantee that a student who has filled in half
  // the form and wants to read it in Uzbek does not lose the half.
  function switchLanguage() {
    setLocale(otherLocale(locale));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Checked here so the answer is instant and names the real problem. It is
    // a courtesy and never a guarantee: submitLessonSignup is a public
    // endpoint and validates all of this again on the server.
    if (fullName.trim().length < 2) {
      setFieldError("name");
      return;
    }
    if (!isCompletePhone(digits)) {
      setFieldError("phone");
      return;
    }
    if (level === "") {
      setFieldError("level");
      return;
    }

    // Written before anything is awaited, so the button answers the press in
    // the same frame rather than the same round trip. The repo-wide rule is in
    // tests/button-responsiveness.test.ts.
    setFieldError("");
    setStatus("sending");
    setServerError("");

    try {
      const result = await submitLessonSignup({
        fullName: fullName.trim(),
        phone: fullPhone(digits),
        telegram: telegram.trim() === "" ? undefined : telegram.trim(),
        englishLevel: level,
        mentorSlug: mentorSlug === "" ? undefined : mentorSlug,
        locale,
      });
      if (result.ok) {
        setStatus("done");
      } else {
        setStatus("error");
        setServerError(result.error);
      }
    } catch {
      // A rejected action must not take the page down: this is a public page
      // and an uncaught throw here would replace the form with an error
      // screen, losing everything the student typed.
      setStatus("error");
      setServerError("");
    }
  }

  const telegramHref = buildTelegramLink(
    mentorName === "" ? TELEGRAM_FALLBACK_MESSAGE : teacherBookingMessage(mentorName),
  );

  const languageButton = (
    <button
      type="button"
      onClick={switchLanguage}
      // The label is the language you would GET, not the one you are in -
      // a student who cannot read the page has to be able to read the way out.
      aria-label={`${other.languageGroupLabel}: ${other.languageName}`}
      className="flex min-h-11 items-center justify-center rounded-[2px] border border-input-border px-4 text-sm font-medium text-text transition-colors hover:border-text-3"
    >
      {other.languageName}
    </button>
  );

  return (
    // lang travels with the locale: half of this panel is Uzbek inside a
    // document whose <html lang> is "en", and without this a screen reader
    // reads the Uzbek out with English pronunciation rules.
    <div lang={locale} className="mx-auto w-full max-w-xl px-4 py-10 sm:py-14">
      <div className="flex justify-end">{languageButton}</div>

      {status === "done" ? (
        <section className="mt-6 rounded-[2px] border border-divider bg-surface p-5 sm:p-6">
          <h1 className="font-heading text-2xl leading-tight text-text sm:text-3xl">
            {copy.successTitle}
          </h1>
          <p className="mt-3 text-sm leading-6 text-pretty text-text-2">
            {fill(copy.successBody, {
              phone: `${PHONE_PREFIX} ${formatPhoneDigits(digits)}`,
            })}
          </p>
          {mentorName !== "" && (
            <p className="mt-2 text-sm leading-6 text-pretty text-text-2">
              {fill(copy.successMentor, { mentor: mentorName })}
            </p>
          )}
          {telegram.trim() !== "" && (
            <p className="mt-2 text-sm leading-6 text-pretty text-text-2">
              {copy.successTelegram}
            </p>
          )}
        </section>
      ) : (
        <>
          {/* The only yellow on this screen. CLAUDE.md caps it at twice, and
              the competitor's version of this pill is a discount percentage -
              see the note in lesson-signup-content.ts for why ours is a date
              and not a number. */}
          <p className="mt-6 inline-flex min-h-8 items-center rounded-[2px] border border-yellow/40 bg-yellow/10 px-3 font-heading text-xs font-semibold tracking-[0.14em] text-yellow uppercase">
            {copy.todayPill}
          </p>

          <h1 className="mt-4 font-heading text-2xl leading-tight font-semibold tracking-tight text-balance text-text sm:text-4xl">
            {copy.headline}
          </h1>
          <p className="mt-4 text-sm leading-6 text-pretty text-text-2 sm:text-base">
            {copy.subhead}
          </p>
          {mentorName !== "" && (
            <p className="mt-3 border-l-2 border-blue pl-3 text-sm leading-6 text-pretty text-text">
              {fill(copy.mentorLine, { mentor: mentorName })}
            </p>
          )}

          <form
            onSubmit={handleSubmit}
            noValidate
            className="mt-6 flex flex-col gap-5 rounded-[2px] border border-divider bg-surface p-4 sm:p-6"
          >
            <div className="flex flex-col gap-1.5">
              <label htmlFor="lesson-name" className="text-sm font-medium text-text">
                {copy.nameLabel}
              </label>
              <input
                id="lesson-name"
                name="fullName"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                aria-invalid={fieldError === "name"}
                aria-describedby={fieldError === "name" ? "lesson-name-error" : undefined}
                placeholder={copy.namePlaceholder}
                className="min-h-11 w-full rounded-[2px] border border-input-border bg-canvas px-3 text-base text-text placeholder:text-text-3 focus:border-blue focus:outline-none"
              />
              {fieldError === "name" && (
                <p id="lesson-name-error" className="text-xs leading-5 text-red">
                  {copy.nameError}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="lesson-phone" className="text-sm font-medium text-text">
                {copy.phoneLabel}
              </label>
              {/* The country code is printed, not typed. Every number this form
                  will take is Uzbek, and a prefix a student can delete is a
                  prefix that arrives half-deleted. */}
              <div className="flex min-h-11 items-stretch rounded-[2px] border border-input-border bg-canvas focus-within:border-blue">
                <span className="flex select-none items-center border-r border-divider px-3 font-heading text-sm text-text-2">
                  {PHONE_PREFIX}
                </span>
                <input
                  id="lesson-phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  required
                  value={formatPhoneDigits(digits)}
                  onChange={(event) => setDigits(phoneDigits(event.target.value))}
                  aria-invalid={fieldError === "phone"}
                  aria-describedby="lesson-phone-hint"
                  placeholder={copy.phonePlaceholder}
                  className="min-h-11 w-full min-w-0 rounded-[2px] bg-transparent px-3 font-heading text-base text-text placeholder:font-sans placeholder:text-text-3 focus:outline-none"
                />
              </div>
              <p id="lesson-phone-hint" className="text-xs leading-5 text-text-3">
                {copy.phoneHint}
              </p>
              {fieldError === "phone" && (
                <p className="text-xs leading-5 text-red">{copy.phoneError}</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="lesson-telegram"
                className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-text"
              >
                {copy.telegramLabel}
                {/* Said in words next to the label rather than implied by the
                    absence of an asterisk. A student who does not use Telegram
                    must be able to see, without trying, that they can skip
                    this and still be called. */}
                <span className="text-xs font-normal text-text-3">({copy.telegramOptional})</span>
              </label>
              <input
                id="lesson-telegram"
                name="telegram"
                type="text"
                autoComplete="off"
                value={telegram}
                onChange={(event) => setTelegram(event.target.value)}
                placeholder={copy.telegramPlaceholder}
                aria-describedby="lesson-telegram-hint"
                className="min-h-11 w-full rounded-[2px] border border-input-border bg-canvas px-3 text-base text-text placeholder:text-text-3 focus:border-blue focus:outline-none"
              />
              <p id="lesson-telegram-hint" className="text-xs leading-5 text-text-3">
                {copy.telegramHint}
              </p>
            </div>

            {/* The competitor's page puts two paid tiers here. The owner
                replaced them: "you are gonna dismiss that booster plus, and
                basic buttons instead over there you are gonna include what is
                your english button where students should be able to choose
                their level". Nothing on this page sells a tier. */}
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-sm font-medium text-text">{copy.levelLegend}</legend>
              <p className="text-xs leading-5 text-text-3">{copy.levelHelp}</p>
              <div className="mt-1.5 flex flex-col gap-2">
                {LEVEL_ORDER.map((value) => {
                  const entry = LEVEL_COPY[locale][value];
                  const chosen = level === value;
                  return (
                    <label
                      key={value}
                      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-[2px] border p-3 transition-colors ${
                        chosen ? "border-blue bg-blue/10" : "border-divider hover:border-input-border"
                      }`}
                    >
                      <input
                        type="radio"
                        name="englishLevel"
                        value={value}
                        checked={chosen}
                        onChange={() => setLevel(value)}
                        className="mt-0.5 size-5 shrink-0 accent-blue"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-text">{entry.label}</span>
                        <span className="mt-0.5 block text-xs leading-5 text-pretty text-text-2">
                          {entry.hint}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {fieldError === "level" && (
                <p className="mt-1 text-xs leading-5 text-red">{copy.levelError}</p>
              )}
            </fieldset>

            {status === "error" && (
              <div
                role="alert"
                className="rounded-[2px] border border-red/40 bg-red/10 p-3 text-sm leading-6"
              >
                <p className="font-medium text-text">{copy.failureTitle}</p>
                <p className="mt-1 text-pretty text-text-2">
                  {serverError === "" ? copy.failureBody : serverError}
                </p>
                <a
                  href={telegramHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex min-h-11 items-center text-blue-on-wash underline underline-offset-4"
                >
                  {copy.failureTelegramCta}
                </a>
              </div>
            )}

            <button
              type="submit"
              disabled={status === "sending"}
              className="flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-4 text-center font-medium text-on-accent transition-opacity disabled:opacity-70"
            >
              {status === "sending" ? copy.submitting : copy.submit}
            </button>

            <p className="text-xs leading-5 text-pretty text-text-3">{copy.privacyNote}</p>
          </form>
        </>
      )}
    </div>
  );
}
