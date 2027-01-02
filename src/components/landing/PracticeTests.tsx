import Link from "next/link";
import { CLIMB_STAGES } from "@/components/climb/ClimbScene";
import { DayCard } from "@/components/climb/DayCard";
import { Section, SectionTitle } from "@/components/landing/Section";

// "FOUR PRACTICE TESTS, ONE SUMMIT": the owner's four covers, one per stage of
// the climb, the climber higher on each. Every cover opens the mocks, where the
// practice tests are (a visitor signs in first).
const COVERS = [
  { corner: "BASE CAMP", height: 0.12 },
  { corner: "THE CLIMB", height: 0.42 },
  { corner: "FINAL RIDGE", height: 0.72 },
  { corner: "SUMMIT", height: 1 },
];

export function PracticeTests() {
  return (
    <Section id="practice-tests">
      <div data-reveal-item="">
        <SectionTitle>
          Four practice tests, <span className="text-blue">one summit</span>
        </SectionTitle>
        <p className="mt-3 text-base text-text-2 sm:text-lg">Each test takes you higher.</p>
      </div>
      <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        {COVERS.map((cover, i) => (
          <li key={cover.corner} data-reveal-item={String(80 * i)}>
            <Link
              href="/app/mocks"
              className="block overflow-hidden rounded-card shadow-[0_18px_40px_-24px_rgb(0_0_0/0.8)] transition-transform duration-200 hover:-translate-y-1"
            >
              <DayCard
                stage={CLIMB_STAGES[i].stage}
                height={cover.height}
                number={i + 1}
                title="PRACTICE TEST"
                corner={cover.corner}
                label={`Practice test ${i + 1}`}
                className="block h-auto w-full"
              />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
