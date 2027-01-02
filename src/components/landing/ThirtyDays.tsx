import Link from "next/link";
import { CLIMB_STAGES, heightOfDay } from "@/components/climb/ClimbScene";
import { DayCard } from "@/components/climb/DayCard";
import { Section, SectionTitle } from "@/components/landing/Section";

// "THE 30-DAY CLIMB": one Daily practice card from each of the owner's four
// stages. The thirty cards themselves are in the app, at /app/climb.
const SHOWN = [1, 12, 20, 30];

export function ThirtyDays() {
  return (
    <Section id="climb">
      <div data-reveal-item="">
        <SectionTitle>
          The <span className="text-blue">30-day</span> climb
        </SectionTitle>
        <p className="mt-3 max-w-2xl text-base text-text-2 sm:text-lg">
          A card a day for 30 days. Practice every day and the climber on your card goes one step higher.
        </p>
      </div>
      <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 lg:grid-cols-4">
        {CLIMB_STAGES.map((stage, i) => (
          <li key={stage.stage} data-reveal-item={String(80 * i)}>
            <Link href="/app/climb" className="group block">
              <span className="block overflow-hidden rounded-card shadow-[0_18px_40px_-24px_rgb(0_0_0/0.8)] transition-transform duration-200 group-hover:-translate-y-1">
                <DayCard
                  stage={stage.stage}
                  height={heightOfDay(SHOWN[i])}
                  number={SHOWN[i]}
                  title="DAILY PRACTICE"
                  label={`Day ${SHOWN[i]} of 30`}
                  className="block h-auto w-full"
                />
              </span>
              <span className="mt-3 block font-heading text-lg font-semibold text-text">
                {i === 3 ? "Summit" : stage.label}
              </span>
              <span className="block text-sm text-text-2">
                Days {stage.from}–{stage.to}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
