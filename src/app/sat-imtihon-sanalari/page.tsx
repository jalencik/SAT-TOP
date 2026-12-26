import Link from "next/link";
import { listExamDates } from "@/lib/profile";
import { getQuestionCount } from "@/lib/site-content";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";
import {
  daysUntilDeadline,
  daysUntilExam,
  deadlineHasPassed,
  examHasPassed,
} from "@/lib/exam-countdown";
import { Footer } from "@/components/landing/Footer";
import { LandingNav } from "@/components/landing/LandingNav";
import { BESIDE_START } from "@/components/landing/start-styles";
import { StartLink } from "@/components/landing/StartLink";
import { SummitEnd } from "@/components/landing/SummitEnd";
import { uzDate, uzNumber } from "@/lib/uz-words";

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
// section names stay in English ("Reading & Writing", "Math") because that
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
    images: [SHARE_PICTURE],
  },
};

// The countdown rules - when an exam counts as past (08:00 Tashkent on the
// day, not midnight), when a deadline counts as past (the END of its day),
// and how many whole days remain - live in src/lib/exam-countdown.ts with
// their own tests. They used to be an inline helper here that compared
// against 00:00, which told students the exam had passed eight hours before
// it started. Read the clock once per render so every row agrees on "now";
// with revalidate at an hour, "bugun" can lag the calendar by up to that.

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
      <main lang="uz" className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 pt-8 pb-12 sm:px-8 sm:pt-14 sm:pb-20">
          <h1 className="max-w-4xl font-heading text-[1.75rem] leading-tight font-semibold text-balance text-text sm:text-4xl">
            SAT imtihon sanalari va ro&apos;yxatdan o&apos;tish muddatlari
          </h1>
          <p className="mt-4 max-w-[34em] leading-relaxed text-pretty text-text-2 sm:text-lg">
            2026&ndash;2027 o&apos;quv yili uchun tasdiqlangan SAT sanalari. Har bir imtihon Toshkent vaqti bilan{" "}
            <span className="font-semibold text-text">ertalab 08:00</span> da boshlanadi. Ro&apos;yxatdan
            o&apos;tishning oxirgi kuni &mdash; imtihondan taxminan ikki hafta oldin.
          </p>

          <div className="mt-8 grid gap-x-16 gap-y-10 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
            {dates.length === 0 ? (
              <p className="self-start rounded-card bg-surface p-5 text-text-2">
                Hozircha yangi sanalar e&apos;lon qilinmagan. College Board yangi kalendarni chiqarganda bu sahifa
                yangilanadi.
              </p>
            ) : (
              <ul className="self-start rounded-card bg-surface">
                {dates.map((d) => {
                  const passed = examHasPassed(d.examDate, now);
                  const left = daysUntilExam(d.examDate, now);
                  return (
                    <li
                      key={d.examDate}
                      className="grid gap-x-8 gap-y-3 border-t border-divider px-4 py-4 first:border-t-0 sm:grid-cols-2 sm:px-6 sm:py-5"
                    >
                      <div>
                        <h2 className="font-heading text-lg leading-snug font-semibold text-text sm:text-xl">
                          {uzDate(d.examDate)}
                        </h2>
                        {/* Three states, in the order they happen: counting down,
                            exam day before 08:00 ("bugun" - today), and past.
                            Exam day is 0 days, never "0 kun qoldi". */}
                        <p className="mt-0.5 text-text-2">
                          {passed ? "o'tib ketdi" : left === 0 ? "bugun" : `${left} kun qoldi`}
                        </p>
                      </div>
                      <dl>
                        <dt className="text-text-2">Ro&apos;yxatdan o&apos;tish muddati</dt>
                        <dd className="mt-0.5 text-text">
                          {d.registrationDeadline ? (
                            <Deadline date={d.registrationDeadline} now={now} />
                          ) : (
                            "hali e'lon qilinmagan"
                          )}
                        </dd>
                      </dl>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* The one thing every ranking page on this query gets wrong, said
                plainly. Not a keyword block - it is the actual reason a student
                misses a deadline. */}
            <section>
              <h2 className="font-heading text-lg font-semibold text-balance text-text sm:text-xl">
                Muddatlar haqida bilib qo&apos;yish kerak bo&apos;lgan narsa
              </h2>
              <p className="mt-2 max-w-[34em] leading-relaxed text-pretty text-text-2">
                College Board muddatlarni AQSh Sharqiy vaqti bo&apos;yicha e&apos;lon qiladi. O&apos;zbekiston UTC+5
                da, ya&apos;ni bizda kun AQShdagidan oldin tugaydi &mdash; shuning uchun oxirgi kunni kutmasdan,
                bir-ikki kun oldin ro&apos;yxatdan o&apos;tgan ma&apos;qul. Ro&apos;yxatdan o&apos;tish College
                Board&apos;ning o&apos;z saytida amalga oshiriladi.
              </p>
            </section>
          </div>

          <p className="mt-8 max-w-[34em] text-xs text-text-3">
            Sanalar College Board&apos;ning xalqaro kalendariga asoslangan va SAT TOP ma&apos;lumotlar bazasidan
            o&apos;qiladi. Ro&apos;yxatdan o&apos;tishdan oldin sanani College Board saytida ham tekshirib oling.
          </p>
        </div>

        {/* The way on to /courses is here because that page once had no link to it
            from anywhere on the site. */}
        <SummitEnd
          title="Imtihonga qanday tayyorlanasiz"
          climber="Imtihon kuni"
          flag="Maqsaddagi ball"
          actions={
            <>
              <StartLink>Bepul mashq qilishni boshlash</StartLink>
              <Link href="/courses" className={BESIDE_START}>
                SAT kurslarini ko&apos;rish
              </Link>
            </>
          }
        >
          {/* Uzbek counts with a singular noun after a number ("3 287 ta savol"),
              so the two branches are not the same sentence with a number dropped
              out of it - the noun changes with it. Both say the same true thing;
              only one of them makes a countable claim. */}
          {questionCount === null
            ? "SAT TOP'da haqiqiy Digital SAT savollari bor va har birining rasmiy yozma izohi mavjud"
            : `SAT TOP'da ${uzNumber(questionCount)} ta haqiqiy Digital SAT savoli bor va har birining rasmiy yozma izohi mavjud`}
          {" "}
          &mdash; javobingiz noto&apos;g&apos;ri bo&apos;lsa, nima uchun noto&apos;g&apos;ri ekanini o&apos;qiysiz.
          To&apos;liq mock imtihonlar haqiqiy imtihon tartibida o&apos;tadi.
        </SummitEnd>
      </main>
      <Footer />
    </div>
  );
}

// A deadline day is still open until it ends in Tashkent, so on the day itself
// it reads "bugun oxirgi kun" (today is the last day), not "muddat tugagan" - a
// student reading this at breakfast can still register.
function Deadline({ date, now }: { date: string; now: number }) {
  const left = daysUntilDeadline(date, now);
  return (
    <>
      {uzDate(date)}
      {deadlineHasPassed(date, now) ? (
        <span className="text-red"> &middot; muddat tugagan</span>
      ) : left === 0 ? (
        <span className="font-semibold text-yellow"> &middot; bugun oxirgi kun</span>
      ) : (
        <span className="text-text-2"> &middot; {left} kun qoldi</span>
      )}
    </>
  );
}
