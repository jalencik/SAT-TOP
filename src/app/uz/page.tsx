import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon } from "@/components/app/icons";
import { Mountain } from "@/components/climb/Mountain";
import { Footer } from "@/components/landing/Footer";
import { LandingNav } from "@/components/landing/LandingNav";
import { ScoreRidge } from "@/components/landing/ScoreRidge";
import { Section, SectionTitle } from "@/components/landing/Section";
import { StartLink } from "@/components/landing/StartLink";
import { deadlineHasPassed } from "@/lib/exam-countdown";
import { buildTelegramLink, courseEnrollMessage } from "@/lib/landing-data";
import { bookALessonHref } from "@/lib/lesson-signup-content";
import { listExamDates } from "@/lib/profile";
import { formatUzs, getQuestionCount, getSiteContent } from "@/lib/site-content";
import { SITE_URL } from "@/lib/site-url";
import { uzDate, uzDay, uzNumber, uzPriceNote, uzRole, uzScoreLabel } from "@/lib/uz-words";

// THE PAGE FOR PARENTS, IN UZBEK.
//
// The landing page speaks to a student who already knows what the SAT is. The
// person who pays for the lessons often does not, and reads Uzbek. So this page
// answers their questions in their order: what is this exam, does it work, who
// teaches, what does it cost, where do I ask.
//
// NO NUMBER IS TYPED HERE EXCEPT THE EXAM'S OWN. Results, teachers and prices are
// the rows from Admin, Landing page, the same ones the English page shows, and
// their words are put into Uzbek by src/lib/uz-words.ts.

export const revalidate = 300;

const TITLE = "SAT imtihoniga tayyorgarlik: ota-onalar uchun";
const DESCRIPTION =
  "SAT nima, o'quvchilarimiz qanday ball olgan, darslarni kim o'tadi va narxi qancha. Barchasi o'zbek tilida, bir sahifada.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/uz", languages: { en: "/", uz: "/uz" } },
  openGraph: {
    type: "website",
    siteName: "SAT TOP",
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/uz`,
    locale: "uz_UZ",
    images: [{ url: "/hero-summit.webp", width: 1448, height: 1086, alt: "SAT TOP" }],
  },
};

const PREPARATION = [
  {
    title: "Har bir savolning yozma izohi bor",
    body: "Javob xato bo'lsa, farzandingiz nima uchun xato ekanini shu zahoti o'qiydi. Savollar imtihondagidek ingliz tilida, izohlar ham.",
  },
  {
    title: "To'liq sinov imtihonlari",
    body: "Savollar soni, vaqti va tartibi haqiqiy imtihondagidek. Oxirida taxminiy ball chiqadi.",
  },
  {
    title: "Natijalar sahifasi",
    body: "Qaysi mavzu yaxshi, qaysi biri hali sust ekani ko'rinib turadi. Keyingi mashqni shunga qarab tanlaydi.",
  },
  {
    title: "O'qituvchi bilan jonli darslar",
    body: "Guruhda yoki yakkama-yakka. O'qituvchilar SAT imtihonini o'zlari ham topshirgan.",
  },
];

const QUESTIONS = [
  {
    ask: "Ingliz tilini bilish shartmi?",
    answer:
      "Ha. SAT to'liq ingliz tilida bo'ladi, saytdagi savollar va izohlar ham shu tilda. Farzandingizning darajasini bilmasangiz, o'qituvchi suhbat paytida aniqlab beradi.",
  },
  {
    ask: "Telefonda tayyorlansa bo'ladimi?",
    answer:
      "Ha, sayt telefonda to'liq ishlaydi. Imtihonning o'zi kompyuter yoki planshetda topshiriladi, shuning uchun sinov imtihonini kompyuterda ham ishlab ko'rgani ma'qul.",
  },
  {
    ask: "Imtihonga qayerda ro'yxatdan o'tiladi?",
    answer:
      "College Board'ning o'z saytida. SAT TOP imtihonga ro'yxatdan o'tkazmaydi, farzandingizni unga tayyorlaydi.",
  },
  {
    ask: "SAT TOP College Board bilan bog'liqmi?",
    answer:
      "Yo'q. SAT imtihonini College Board o'tkazadi. SAT TOP esa mustaqil o'quv platformasi, College Board unga aloqador emas va uni tasdiqlamagan.",
  },
];

export default async function ParentsPage() {
  const [{ results, teachers, courses }, questionCount, dates] = await Promise.all([
    getSiteContent(),
    getQuestionCount(),
    // The calendar is one line of this page. If it can't be read, the line is
    // left out and the page still stands.
    listExamDates().catch(() => []),
  ]);
  const { stats } = results;
  // A server component, drawn once for the whole five minutes above, so the
  // clock can't jump between two draws. /sat-imtihon-sanalari does the same.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  // The next exam a student can still register for.
  const next = dates.find((d) => d.registrationDeadline && !deadlineHasPassed(d.registrationDeadline, now));

  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />
      <main lang="uz" className="flex-1">
        <section className="relative isolate -mt-[65px] overflow-hidden bg-sky pt-[65px] text-sky-ink">
          <Mountain
            climb={{ height: 0, label: "Farzandingiz, bugun", flag: "Maqsaddagi ball" }}
            className="lg:h-[max(520px,30vw)]"
          />
          <div className="mx-auto w-full max-w-6xl px-5 pt-4 pb-[19rem] sm:px-8 sm:pt-8 lg:min-h-[35rem] lg:pt-14 lg:pb-16">
            <div className="max-w-[34rem]">
              <h1 className="font-heading text-[2rem] leading-[1.15] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.125rem]">
                Farzandingizni SAT imtihoniga tayyorlaymiz.
              </h1>
              <p className="mt-4 max-w-[30rem] text-[1.0625rem] leading-relaxed text-pretty text-sky-ink-2 lg:mt-5 lg:text-lg">
                Saytda {questionCount === null ? "" : `${uzNumber(questionCount)} ta `}savol va har birining izohi bor.
                Jonli darslarni esa bu imtihonni o&apos;zi topshirgan o&apos;qituvchilar o&apos;tadi.
              </p>
              <div className="mt-6 flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4 lg:mt-8">
                <StartLink href={bookALessonHref()}>Darsga yozilish</StartLink>
                <a
                  href="#narxlar"
                  className="flex min-h-11 items-center justify-center px-2 font-medium underline underline-offset-4 hover:text-sky-ink-2"
                >
                  Narxlarni ko&apos;rish
                </a>
              </div>
            </div>
          </div>
        </section>

        <Section id="sat">
          <SectionTitle>SAT nima?</SectionTitle>
          <p className="mt-4 max-w-[34em] text-base leading-relaxed text-pretty text-text-2 sm:text-lg">
            SAT &mdash; AQSh va boshqa davlatlardagi ko&apos;plab universitetlar qabul qiladigan xalqaro imtihon.
            Universitetga hujjat topshirganda SAT balli o&apos;quvchining bilim darajasini ko&apos;rsatadi.
          </p>
          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-7 lg:grid-cols-4 lg:gap-x-10">
            <Fact name="Ball" value="400–1600">
              Ikki qism, har biri 200 dan 800 gacha
            </Fact>
            <Fact name="Savollar" value="98 ta">
              Ingliz tili va matematika
            </Fact>
            <Fact name="Vaqt" value="2 soat 14 daqiqa">
              Kompyuter yoki planshetda
            </Fact>
            {next?.registrationDeadline && (
              <Fact name="Yaqin imtihon" value={uzDate(next.examDate)}>
                Ro&apos;yxatdan o&apos;tish {uzDay(next.registrationDeadline)}gacha
              </Fact>
            )}
          </dl>
          <Link
            href="/sat-imtihon-sanalari"
            className="mt-5 inline-flex min-h-11 items-center gap-2 font-medium text-blue underline-offset-4 hover:underline"
          >
            Barcha imtihon sanalari
            <ArrowRightIcon className="h-5 w-5" strokeWidth={2} />
          </Link>
        </Section>

        <Section id="natijalar">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-center lg:gap-14">
            <div>
              <SectionTitle>O&apos;quvchilarimiz olgan ballar</SectionTitle>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-pretty text-text-2 sm:text-lg">
                Biz bilan tayyorlangan {stats.studentCount} nafar o&apos;quvchi imtihonni topshirdi. Har birining
                natijasi {stats.minImprovement}&ndash;{stats.maxImprovement} ballga oshdi, o&apos;rtacha{" "}
                {stats.averageImprovement} ballga.
              </p>
            </div>
            <div>
              <ScoreRidge
                ours={stats.averageScore}
                oursLabel="O'quvchilarimiz o'rtachasi"
                others={stats.benchmarkScore}
                othersLabel="Umumiy o'rtacha"
              />
              <p className="mt-2 max-w-md text-xs leading-5 text-pretty text-text-3">
                Umumiy o&apos;rtacha manbasi: <span lang="en">{stats.benchmarkSource}</span>. Chiziq 400 dan 1600 gacha,
                ya&apos;ni SAT ballarining butun oralig&apos;i.
              </p>
            </div>
          </div>
        </Section>

        <Section id="tayyorgarlik">
          <SectionTitle>Farzandingiz qanday tayyorlanadi</SectionTitle>
          <ul className="mt-8 grid gap-x-14 gap-y-7 sm:grid-cols-2">
            {PREPARATION.map((item) => (
              <li key={item.title} className="flex gap-3">
                <CheckIcon className="mt-0.5 h-6 w-6 shrink-0 text-green" strokeWidth={2} />
                <div className="min-w-0">
                  <h3 className="text-lg leading-snug font-semibold text-text">{item.title}</h3>
                  <p className="mt-1 text-base leading-relaxed text-pretty text-text-2">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        {teachers.items.length > 0 && (
          <Section id="oqituvchilar">
            <SectionTitle>O&apos;qituvchilar va jamoa</SectionTitle>
            <ul
              className={`mt-8 grid gap-3 sm:grid-cols-2 lg:gap-4 ${teachers.items.length % 3 === 0 ? "lg:grid-cols-3" : ""}`}
            >
              {teachers.items.map((teacher) => (
                <li key={teacher.id} className="flex items-center gap-4 rounded-card bg-surface p-4">
                  <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-control bg-lift">
                    {teacher.photoUrl !== "" && (
                      <Image
                        src={teacher.photoUrl}
                        alt={teacher.name}
                        fill
                        sizes="80px"
                        className="object-cover object-top"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg leading-snug font-semibold text-balance text-text">{teacher.name}</h3>
                    <p className="text-base text-text-2">{uzRole(teacher.role)}</p>
                    <p className="mt-1 font-heading font-semibold text-text">{uzScoreLabel(teacher.scoreLabel)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {courses.items.length > 0 && (
          <Section id="narxlar">
            <SectionTitle>Jonli darslar narxi</SectionTitle>
            <p className="mt-4 max-w-[34em] text-base leading-relaxed text-pretty text-text-2 sm:text-lg">
              Saytda mustaqil mashq qilish bepul, karta ham kerak emas. Bu narxlar o&apos;qituvchi bilan jonli darslar
              uchun.
            </p>
            <div className="mt-8 grid items-stretch gap-4 lg:grid-cols-3 lg:gap-5">
              {courses.items.map((course) => (
                <article key={course.id} className="flex flex-col rounded-card bg-surface p-5 sm:p-7">
                  <h3 lang="en" className="font-heading text-xl leading-snug font-semibold text-balance text-text">
                    {course.title.replace(/ — /g, "\u00a0— ")}
                  </h3>
                  <dl className="mt-4 mb-6 space-y-3">
                    {course.prices.map((price) => (
                      <div key={`${price.amount}-${price.note}`} className="flex flex-col-reverse">
                        <dt className="text-base text-text-2">{uzPriceNote(price.note)}</dt>
                        <dd className="font-heading text-xl font-semibold text-text">{formatUzs(price.amount)}</dd>
                      </div>
                    ))}
                  </dl>
                  <a
                    href={buildTelegramLink(courseEnrollMessage(course.title))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-control bg-blue-button px-5 text-base font-medium text-on-accent hover:brightness-110"
                  >
                    Telegramda yozish
                    <ArrowRightIcon className="h-5 w-5" strokeWidth={2} />
                  </a>
                </article>
              ))}
            </div>
          </Section>
        )}

        <Section id="savollar">
          <SectionTitle>Ota-onalar so&apos;raydigan savollar</SectionTitle>
          <dl className="mt-8 grid gap-x-14 gap-y-7 sm:grid-cols-2">
            {QUESTIONS.map((item) => (
              <div key={item.ask}>
                <dt className="text-lg leading-snug font-semibold text-text">{item.ask}</dt>
                <dd className="mt-1 text-base leading-relaxed text-pretty text-text-2">{item.answer}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <section className="relative isolate overflow-hidden bg-sky text-sky-ink">
          <Mountain climb={{ height: 1, label: "Imtihon kuni", flag: "Maqsaddagi ball" }} className="lg:h-[max(520px,30vw)]" />
          <div aria-hidden="true" className="mountain-foot absolute inset-x-0 bottom-0 -z-10 h-14 [--foot:var(--color-bar)]" />
          <div className="mx-auto w-full max-w-6xl px-5 pt-12 pb-[20.5rem] sm:px-8 lg:min-h-[35rem] lg:pt-24 lg:pb-16">
            <div className="max-w-[34rem]">
              <h2 className="font-heading text-[1.75rem] leading-tight font-semibold text-balance sm:text-[2.75rem]">
                Savolingiz bormi? Yozing.
              </h2>
              <p className="mt-4 max-w-[28rem] text-[1.0625rem] leading-relaxed text-pretty text-sky-ink-2 lg:text-lg">
                Ism va telefon raqamingizni qoldiring, o&apos;qituvchi sizga qo&apos;ng&apos;iroq qiladi. Yozish
                qulay bo&apos;lsa, Telegramda javob beramiz.
              </p>
              <div className="mt-6 flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4 lg:mt-8">
                <StartLink href={bookALessonHref()}>Darsga yozilish</StartLink>
                <a
                  href={buildTelegramLink("Salom! Farzandim uchun SAT darslari haqida so'ramoqchi edim.")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center justify-center px-2 font-medium underline underline-offset-4 hover:text-sky-ink-2"
                >
                  Telegramda yozish
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

// The name of a fact comes first for a screen reader and stands over it on the
// screen; the line under it belongs to the same fact.
function Fact({ name, value, children }: { name: string; value: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-base text-text-2">{name}</dt>
      <dd className="mt-1 font-heading text-xl leading-tight font-semibold text-balance text-text sm:text-2xl">{value}</dd>
      <dd className="mt-1.5 text-base leading-snug text-pretty text-text-2">{children}</dd>
    </div>
  );
}
