import Link from "next/link";
import { listExamDates } from "@/lib/profile";
import { getQuestionCount } from "@/lib/site-content";
import { SITE_URL } from "@/lib/site-url";
import {
  daysUntilDeadline,
  daysUntilExam,
  deadlineHasPassed,
  examHasPassed,
} from "@/lib/exam-countdown";
import { LandingNav } from "@/components/landing/LandingNav";
import { Footer } from "@/components/landing/Footer";

// SAT exam dates and registration deadlines, for students in Uzbekistan.
//
// WHY THIS PAGE EXISTS, and why it is not SEO filler.
//
// Search research on 2026-09-05 found that a Samarkand tuition centre
// (satsamarkand.uz/schedule/) currently outranks College Board itself for
// "SAT test dates Uzbekistan" - so this is a query a local site can genuinely
// win. More importantly the ranking sources CONTRADICT each other on the exam
// fee ($60 vs $104 vs $103-120), and none of them state deadlines in Tashkent
// time, which is the single thing that actually trips a student up: College
// Board publishes deadlines in US Eastern Time and Uzbekistan is UTC+5.
//
// It is also the one public page this site can build from data it already
// holds and has already had confirmed: sat_exam_dates carries the owner's own
// verified calendar plus registration deadlines
// (20260902180000_correct_sat_exam_dates_and_deadlines.sql). Nothing here is
// invented, and it is read live from the database rather than typed into the
// page, so it cannot rot into being wrong while looking authoritative.
//
// Deliberately NOT added: Event structured data. This app does not run the
// SAT and is not its organiser; marking these up as our own events would be
// exactly the fabricated schema that gets a site penalised rather than
// featured.
//
// LANGUAGE. The body is Uzbek because that is what the research found
// students actually search - "SAT imtihoni", "SAT imtihon sanalari" - while
// section names stay in English ("Reading and Writing", "Math") because that
// is how Uzbek students and every competitor already write them. The root
// layout declares lang="en" for the whole document, so the Uzbek block is
// wrapped in its own lang="uz" rather than being served under a lie. That is
// a correctness fix for screen readers first and a search signal second.

export const revalidate = 3600;

export const metadata = {
  title: "SAT imtihon sanalari va ro'yxatdan o'tish muddatlari",
  description:
    "2026-2027 SAT imtihon sanalari va ro'yxatdan o'tishning oxirgi kunlari, O'zbekistondagi o'quvchilar uchun Toshkent vaqtida. Har bir sanaga qolgan kunlar bilan.",
  alternates: { canonical: "/sat-imtihon-sanalari" },
  openGraph: {
    title: "SAT imtihon sanalari 2026-2027 · SAT TOP",
    description:
      "SAT imtihon sanalari va ro'yxatdan o'tish muddatlari, Toshkent vaqtida.",
    url: `${SITE_URL}/sat-imtihon-sanalari`,
    // Next does not deep-merge openGraph: this block replaces the root
    // layout's wholesale, images included. Without this line the page had
    // og:title and og:url and no og:image (production, 2026-09-05). Same
    // asset as src/app/layout.tsx.
    images: [
      {
        url: "/hero-summit.webp",
        width: 1448,
        height: 1086,
        alt: "SAT TOP — Digital SAT practice platform",
      },
    ],
  },
};

// The countdown rules - when an exam counts as past (08:00 Tashkent on the
// day, not midnight), when a deadline counts as past (the END of its day),
// and how many whole days remain - live in src/lib/exam-countdown.ts with
// their own tests. They used to be an inline helper here that compared
// against 00:00, which told students the exam had passed eight hours before
// it started. Read the clock once per render so every row agrees on "now";
// with revalidate at an hour, "bugun" can lag the calendar by up to that.

function uzDate(isoDate: string): string {
  // Uzbek month names written out rather than pulled from Intl: Node's ICU
  // build on the deploy target cannot be assumed to carry the uz-Latn locale,
  // and a page whose whole purpose is dates must not fall back to English
  // month names on some deploys and not others.
  const MONTHS = [
    "yanvar", "fevral", "mart", "aprel", "may", "iyun",
    "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
  ];
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${d}-${MONTHS[m - 1]} ${y}`;
}

// Thousands grouped with a non-breaking space - "3 287" - which is how Uzbek
// writes them and what this page already had typed into it by hand. Grouped
// from the en-US result and then substituted rather than asked of an uz-Latn
// locale, for the same reason the month names above are written out: the
// deploy target's ICU data cannot be assumed to carry uz-Latn, and a page
// about numbers must not group them one way on one deploy and another way on
// the next.
function uzNumber(n: number): string {
  return n.toLocaleString("en-US").replace(/,/g, "\u00A0");
}

export default async function SatExamDatesPage() {
  // Two reads, in parallel, both cached by `revalidate` above - so in
  // production this page asks the database twice an hour, not twice a visit.
  //
  // The question count is READ, not typed. This page used to state the size of
  // the bank from memory while its two sibling public pages (/sat-mavzulari
  // and the landing hero) both counted it live, which is CLAUDE.md's "never
  // hardcode student statistics in the UI" applied to the one number a
  // competitor would check first. getQuestionCount returns null rather than a
  // guess when the bank cannot be read, and the sentence below then does
  // without the figure entirely - the same degrade Hero.tsx makes.
  const [dates, questionCount] = await Promise.all([listExamDates(), getQuestionCount()]);
  // react-hooks/purity flags Date.now() as reachable from render. Its concern
  // is a client component re-rendering and getting a different value each
  // time; this is an async Server Component rendered once per request (and
  // cached for the hour above), and the wall clock is the one input a
  // countdown cannot do without. Read it here, once, in the open - not
  // through a wrapper that would satisfy the linter by hiding the call.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />
      <main className="flex-1 px-4 py-10 sm:px-6">
        <div lang="uz" className="mx-auto w-full max-w-2xl">
          <h1 className="font-heading text-3xl text-text sm:text-4xl">
            SAT imtihon sanalari va ro&apos;yxatdan o&apos;tish muddatlari
          </h1>
          <p className="mt-3 text-text-2">
            2026&ndash;2027 o&apos;quv yili uchun tasdiqlangan SAT sanalari. Har bir imtihon
            Toshkent vaqti bilan <span className="text-text">ertalab 08:00</span> da boshlanadi.
            Ro&apos;yxatdan o&apos;tishning oxirgi kuni &mdash; imtihondan taxminan ikki hafta oldin.
          </p>

          {dates.length === 0 ? (
            <p className="mt-8 rounded-card border border-divider bg-surface p-5 text-text-2">
              Hozircha yangi sanalar e&apos;lon qilinmagan. College Board yangi kalendarni
              chiqarganda bu sahifa yangilanadi.
            </p>
          ) : (
            <ul className="mt-8 flex flex-col gap-3">
              {dates.map((d) => {
                const passed = examHasPassed(d.examDate, now);
                const left = daysUntilExam(d.examDate, now);
                const deadlinePassed = d.registrationDeadline
                  ? deadlineHasPassed(d.registrationDeadline, now)
                  : null;
                const deadlineLeft = d.registrationDeadline
                  ? daysUntilDeadline(d.registrationDeadline, now)
                  : null;
                return (
                  <li
                    key={d.examDate}
                    className="rounded-card border border-divider bg-surface p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h2 className="font-heading text-xl text-text">{uzDate(d.examDate)}</h2>
                      {/* Three states, in the order they happen: counting
                          down, exam day before 08:00 ("bugun" - today), and
                          past. Exam day is 0 days, never "0 kun qoldi". */}
                      <span className="text-sm text-text-3">
                        {passed ? "o'tib ketdi" : left === 0 ? "bugun" : `${left} kun qoldi`}
                      </span>
                    </div>
                    <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-text-3">Imtihon boshlanishi</dt>
                        <dd className="text-text">08:00, Toshkent vaqti</dd>
                      </div>
                      <div>
                        <dt className="text-text-3">Ro&apos;yxatdan o&apos;tish muddati</dt>
                        <dd className="text-text">
                          {d.registrationDeadline ? (
                            <>
                              {uzDate(d.registrationDeadline)}
                              {/* A deadline day is still open until it ends in
                                  Tashkent, so on the day itself it reads
                                  "bugun oxirgi kun" (today is the last day),
                                  not "muddat tugagan" - a student reading
                                  this at breakfast can still register. */}
                              {deadlinePassed && (
                                <span className="text-red"> &middot; muddat tugagan</span>
                              )}
                              {deadlinePassed === false && deadlineLeft === 0 && (
                                <span className="text-yellow"> &middot; bugun oxirgi kun</span>
                              )}
                              {deadlinePassed === false && deadlineLeft !== null && deadlineLeft > 0 && (
                                <span className="text-text-3"> &middot; {deadlineLeft} kun qoldi</span>
                              )}
                            </>
                          ) : (
                            <span className="text-text-3">hali e&apos;lon qilinmagan</span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </li>
                );
              })}
            </ul>
          )}

          {/* The one thing every ranking page on this query gets wrong, said
              plainly. Not a keyword block - it is the actual reason a student
              misses a deadline. */}
          <section className="mt-10">
            <h2 className="font-heading text-xl text-text">
              Muddatlar haqida bilib qo&apos;yish kerak bo&apos;lgan narsa
            </h2>
            <p className="mt-2 text-text-2">
              College Board muddatlarni AQSh Sharqiy vaqti bo&apos;yicha e&apos;lon qiladi.
              O&apos;zbekiston UTC+5 da, ya&apos;ni bizda kun AQShdagidan oldin tugaydi &mdash;
              shuning uchun oxirgi kunni kutmasdan, bir-ikki kun oldin ro&apos;yxatdan
              o&apos;tgan ma&apos;qul. Ro&apos;yxatdan o&apos;tish College Board&apos;ning o&apos;z saytida
              amalga oshiriladi.
            </p>
          </section>

          <section className="mt-8">
            <h2 className="font-heading text-xl text-text">Imtihonga qanday tayyorlanasiz</h2>
            {/* Uzbek counts with a singular noun after a number ("3 287 ta
                savol"), so the two branches are not the same sentence with a
                number dropped out of it - the noun changes with it. Both say
                the same true thing; only one of them makes a countable claim. */}
            <p className="mt-2 text-text-2">
              {questionCount === null
                ? "SAT TOP'da haqiqiy Digital SAT savollari bor va har birining rasmiy yozma izohi mavjud"
                : `SAT TOP'da ${uzNumber(questionCount)} ta haqiqiy Digital SAT savoli bor va har birining rasmiy yozma izohi mavjud`}
              {" "}
              &mdash; javobingiz noto&apos;g&apos;ri bo&apos;lsa, nima uchun noto&apos;g&apos;ri
              ekanini o&apos;qiysiz. To&apos;liq mock imtihonlar haqiqiy imtihon tartibida
              o&apos;tadi.
            </p>
            {/* Internal links, because the research found /courses had ZERO
                inbound links from anywhere on the site - it was reachable only
                by typing the URL. */}
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/sign-in"
                className="flex min-h-11 items-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent"
              >
                Bepul mashq qilishni boshlash
              </Link>
              <Link
                href="/courses"
                className="flex min-h-11 items-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
              >
                SAT kurslarini ko&apos;rish
              </Link>
            </div>
          </section>

          <p className="mt-10 text-xs text-text-3">
            Sanalar College Board&apos;ning xalqaro kalendariga asoslangan va SAT TOP
            ma&apos;lumotlar bazasidan o&apos;qiladi. Ro&apos;yxatdan o&apos;tishdan oldin sanani
            College Board saytida ham tekshirib oling.
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
