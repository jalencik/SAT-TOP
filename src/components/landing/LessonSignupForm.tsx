"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { flushSync } from "react-dom";
import {
  TELEGRAM_ADMIN_USERNAME,
  buildTelegramLink,
  teacherBookingMessage,
} from "@/lib/landing-data";
import { submitLessonSignup, type EnglishLevel } from "@/lib/lesson-signups";
import {
  COPY,
  LEVEL_COPY,
  LEVEL_ORDER,
  MAX_NAME_CHARS,
  PHONE_PREFIX,
  TELEGRAM_FALLBACK_MESSAGE,
  cannotBeTelegram,
  formatPhoneDigits,
  fullPhone,
  hasRealCode,
  isCompletePhone,
  isName,
  otherLocale,
  phoneDigits,
  type HeadlineSegment,
  type Locale,
} from "@/lib/lesson-signup-content";
import { Mountain } from "@/components/climb/Mountain";
import { LandingNav } from "@/components/landing/LandingNav";
import { ChevronDownIcon } from "@/components/practice/exam-icons";

// EVERYTHING ON /book-a-lesson ABOVE THE FOOTER: the menu, and the form in the
// sky at the foot of the mountain, the way the sign-in page has it.
//
// WHY IT IS ALL ONE CLIENT COMPONENT, the menu included. The button for the
// language has to change the menu, the headline, the labels, the six level
// descriptions and the last message together: they are one page in one
// language, and a half-switched page is worse than an untranslated one.
//
// SWITCHING THE LANGUAGE CANNOT WIPE WHAT WAS TYPED, and the reason is how it is
// built rather than care: `locale` is one piece of state and the four answers
// are four others, all here, and every field shows its own state. Nothing
// remounts, because nothing here is keyed on the locale - that one line is the
// only way to break this, so tests/lesson-signup.test.ts asserts it is absent.
//
// WHY NOT /uz/book-a-lesson beside /book-a-lesson: switching would then be a
// navigation in the middle of a form, on a slow connection. A visitor who comes
// from the Uzbek page for parents starts in Uzbek (`startIn`) all the same.

const FIELD =
  "min-h-11 w-full scroll-mt-32 rounded-control border border-input-border bg-canvas px-3 text-base text-text placeholder:text-text-3 aria-invalid:border-red";

const TONE_CLASS = { yellow: "text-yellow", blue: "text-blue" };

// WHO THE LESSON IS WITH (Dec 26 audit, F-009): a teacher's "Book a lesson"
// opened this form with no sign of which teacher it was for. The row comes
// only from the published teacher list, never from the address (see the
// page), and the general form shows none.
const MENTOR_COPY: Record<Locale, { with: string; change: string }> = {
  en: { with: "Your lesson with", change: "Change teacher" },
  uz: { with: "Darsingiz ustozi", change: "Ustozni almashtirish" },
};

export function LessonSignupForm({
  mentorSlug,
  mentorName,
  mentorRole = "",
  mentorScore = "",
  mentorPhoto = "",
  startIn,
}: {
  mentorSlug: string;
  mentorName: string;
  mentorRole?: string;
  mentorScore?: string;
  mentorPhoto?: string;
  startIn: Locale;
}) {
  const [locale, setLocale] = useState<Locale>(startIn);

  const [fullName, setFullName] = useState("");
  const [digits, setDigits] = useState("");
  const [telegram, setTelegram] = useState("");
  const [level, setLevel] = useState<EnglishLevel | "">("");

  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [askedFor, setAskedFor] = useState("");
  // A sentence the server chose to show, when it has one. Empty means "no
  // sentence of mine" and the written failure copy below is used instead -
  // never a raw exception message, which in a production build is React's
  // masked paragraph and on a dropped mobile connection is "Failed to fetch".
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  const copy = COPY[locale];
  const other = COPY[otherLocale(locale)];

  // The first answer the form cannot go without. The button asks for it, and
  // the red words are gone as soon as it is there. A name or a number the server
  // would refuse counts as missing: its refusal has no words, so the student
  // would read that the connection is bad.
  const missing = !isName(fullName)
    ? "name"
    : !isCompletePhone(digits) || !hasRealCode(digits)
      ? "phone"
      : level === ""
        ? "level"
        : "";
  const wrong = askedFor === missing ? missing : "";

  // The message that the form was sent stands where the form began, and a
  // student who has just pressed the button is at the other end of it.
  const sent = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (status === "done") sent.current?.focus();
  }, [status]);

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
    if (missing !== "" || level === "") {
      // The words first, then the focus: on a phone the button is at the bottom
      // of the form and the empty field can be off the screen above it.
      flushSync(() => setAskedFor(missing));
      document.getElementById(`lesson-${missing}`)?.focus();
      return;
    }

    // Written before anything is awaited, so the button answers the press in
    // the same frame rather than the same round trip. The repo-wide rule is in
    // tests/button-responsiveness.test.ts.
    setStatus("sending");
    setServerError("");
    setBusy(false);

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
        setBusy(result.busy === true);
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

  // The last sentence either side of its {telegram} link. split() always
  // returns at least one element, so [0] is safe even if a future translation
  // drops the placeholder - the sentence would still print, without the link.
  const successParts = copy.successBody.split("{telegram}");

  return (
    <>
      <LandingNav language={locale} />
      {/* lang travels with the locale: the document's own <html lang> is "en",
          and without this a screen reader reads the Uzbek out in English. */}
      <main lang={locale} className="relative isolate flex-1 overflow-hidden bg-sky text-sky-ink">
        <Mountain
          climb={{ height: status === "done" ? 0.12 : 0, label: copy.climber, flag: copy.flag }}
          className="lg:h-[max(520px,30vw)]"
        />
        {/* The forest runs into the footer, not into the page. */}
        <div aria-hidden="true" className="mountain-foot absolute inset-x-0 bottom-0 -z-10 h-14 [--foot:var(--color-bar)]" />
        <div className="mx-auto w-full max-w-6xl px-5 pt-3 pb-[20.5rem] sm:px-8 lg:pt-8 lg:pb-32">
          <div className="mx-auto max-w-[30rem] lg:mx-0">
            <button
              type="button"
              onClick={switchLanguage}
              // The label is the language you would GET, not the one you are in:
              // a student who cannot read the page has to be able to read the way out.
              aria-label={`${other.languageGroupLabel}: ${other.languageName}`}
              className="ml-auto flex min-h-11 items-center font-medium text-sky-ink underline underline-offset-4"
            >
              {other.languageName}
            </button>

            <div className="mt-1 rounded-card bg-surface p-5 text-text sm:p-7">
              {status === "done" ? (
                <>
                  <h1
                    ref={sent}
                    tabIndex={-1}
                    className="scroll-mt-32 font-heading text-2xl leading-tight font-semibold text-balance outline-none sm:text-[1.75rem]"
                  >
                    <Segments of={copy.successTitle} />
                  </h1>
                  {/* THE HANDLE IS A LINK, not something to copy out by hand. This
                      is the one sentence a student has left if nobody rings them,
                      and it is read on a phone. The sentence stays whole in the
                      copy deck, because word order is exactly what differs between
                      the two languages. */}
                  <p className="mt-3 leading-relaxed text-pretty text-text-2">
                    {successParts[0]}
                    <a
                      href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-3 text-blue-on-wash underline underline-offset-4"
                    >
                      @{TELEGRAM_ADMIN_USERNAME}
                    </a>
                    {successParts[1] ?? ""}
                  </p>
                </>
              ) : (
                <>
                  {/* Which two words are colored is decided per language in
                      lesson-signup-content.ts, because the Uzbek line does not
                      put them in the same place. */}
                  {mentorName !== "" && (
                    <div className="mb-5 flex items-center gap-3 rounded-control bg-canvas p-3">
                      {mentorPhoto !== "" && (
                        <Image
                          src={mentorPhoto}
                          alt=""
                          width={56}
                          height={56}
                          className="h-14 w-14 shrink-0 rounded-full object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-text-2">{MENTOR_COPY[locale].with}</p>
                        <p className="font-semibold">{mentorName}</p>
                        {(mentorRole !== "" || mentorScore !== "") && (
                          <p className="text-sm text-text-2">
                            {[mentorRole, mentorScore].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </div>
                      <Link
                        href={locale === "uz" ? "/uz#oqituvchilar" : "/#teachers"}
                        className="flex min-h-11 shrink-0 items-center text-sm text-blue-on-wash underline underline-offset-4"
                      >
                        {MENTOR_COPY[locale].change}
                      </Link>
                    </div>
                  )}
                  <h1 className="font-heading text-2xl leading-tight font-semibold text-balance sm:text-[1.75rem]">
                    <Segments of={copy.headline} />
                  </h1>
                  <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-5">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lesson-name" className="font-medium">
                        {copy.nameLabel}
                      </label>
                      <input
                        id="lesson-name"
                        name="fullName"
                        type="text"
                        autoComplete="name"
                        required
                        maxLength={MAX_NAME_CHARS}
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        aria-invalid={wrong === "name"}
                        aria-describedby={wrong === "name" ? "lesson-name-error" : undefined}
                        placeholder={copy.namePlaceholder}
                        className={FIELD}
                      />
                      {wrong === "name" && (
                        <p id="lesson-name-error" className="text-sm text-red">
                          {copy.nameError}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lesson-phone" className="font-medium">
                        {copy.phoneLabel}
                      </label>
                      {/* The country code is printed, not typed. Every number this
                          form will take is Uzbek, and a prefix a student can delete
                          is a prefix that arrives half-deleted. */}
                      <div className="relative">
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-text-2"
                        >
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
                          aria-invalid={wrong === "phone"}
                          aria-describedby={wrong === "phone" ? "lesson-phone-error" : "lesson-phone-hint"}
                          placeholder={copy.phonePlaceholder}
                          className={`${FIELD} pl-16`}
                        />
                      </div>
                      {wrong === "phone" ? (
                        <p id="lesson-phone-error" className="text-sm text-pretty text-red">
                          {isCompletePhone(digits) ? copy.phoneCodeError : copy.phoneError}
                        </p>
                      ) : (
                        <p id="lesson-phone-hint" className="text-sm text-pretty text-text-2">
                          {copy.phoneHint}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lesson-telegram" className="flex flex-wrap items-baseline gap-x-2 font-medium">
                        {copy.telegramLabel}
                        {/* Said in words next to the label rather than implied by
                            the absence of an asterisk. A student who does not use
                            Telegram must be able to see, without trying, that they
                            can skip this and still be called. */}
                        <span className="text-sm font-normal text-text-2">({copy.telegramOptional})</span>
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
                        className={FIELD}
                      />
                      <p id="lesson-telegram-hint" className="text-sm text-pretty text-text-2">
                        {cannotBeTelegram(telegram) ? copy.telegramNote : copy.telegramHint}
                      </p>
                    </div>

                    {/* THE LEVELS ARE ONE ROW THAT OPENS, not six cards: a phone
                        would have to scroll past all six to reach the button. The
                        description of the level appears under it once it is picked,
                        when it helps a student check themselves.

                        A NATIVE select, not a custom listbox: on the cheap Androids
                        this page is built for, the system picker is the control the
                        student already knows, it opens instantly, and it cannot lose
                        a keypress. Only the platform's arrow is replaced. */}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lesson-level" className="font-medium">
                        {copy.levelLegend}
                      </label>
                      <div className="relative">
                        <select
                          id="lesson-level"
                          name="englishLevel"
                          required
                          value={level}
                          onChange={(event) =>
                            // Narrowed against LEVEL_ORDER rather than cast. The value
                            // arrives as a bare string off a DOM node, and the guard
                            // that would type it lives in the signup module, which
                            // this component is not allowed to take plain values out
                            // of - see the import test.
                            setLevel(LEVEL_ORDER.find((value) => value === event.target.value) ?? "")
                          }
                          aria-invalid={wrong === "level"}
                          aria-describedby={
                            wrong === "level" ? "lesson-level-error" : level === "" ? undefined : "lesson-level-hint"
                          }
                          className={`${FIELD} appearance-none pr-10`}
                        >
                          {/* Disabled rather than merely empty, so the placeholder is
                              what an unanswered question looks like and never something
                              a student can choose on purpose. */}
                          <option value="" disabled className="bg-canvas text-text-3">
                            {copy.levelPlaceholder}
                          </option>
                          {LEVEL_ORDER.map((value) => (
                            <option key={value} value={value} className="bg-canvas text-text">
                              {LEVEL_COPY[locale][value].label}
                            </option>
                          ))}
                        </select>
                        {/* Only paint: a press on it must still open the select. */}
                        <ChevronDownIcon
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-text-2"
                        />
                      </div>
                      {level !== "" && (
                        <p id="lesson-level-hint" className="text-sm text-pretty text-text-2">
                          {LEVEL_COPY[locale][level].hint}
                        </p>
                      )}
                      {wrong === "level" && (
                        <p id="lesson-level-error" className="text-sm text-red">
                          {copy.levelError}
                        </p>
                      )}
                    </div>

                    {status === "error" && (
                      <div role="alert" className="rounded-control bg-red/12 px-4 py-3">
                        <p className="font-medium text-red">{copy.failureTitle}</p>
                        <p className="mt-1 text-pretty text-text-2">
                          {busy ? copy.busyBody : serverError === "" ? copy.failureBody : serverError}
                        </p>
                        <a
                          href={telegramHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center text-blue-on-wash underline underline-offset-4"
                        >
                          {copy.failureTelegramCta}
                        </a>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={status === "sending"}
                      className="flex min-h-12 w-full items-center justify-center rounded-control bg-blue-button px-4 text-center font-medium text-on-accent hover:brightness-110 disabled:opacity-70"
                    >
                      {status === "sending" ? copy.submitting : copy.submit}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

// A line in which some words have a color of their own.
function Segments({ of }: { of: readonly HeadlineSegment[] }) {
  return of.map((segment, index) => (
    <span key={index} className={segment.tone && TONE_CLASS[segment.tone]}>
      {segment.text}
    </span>
  ));
}
