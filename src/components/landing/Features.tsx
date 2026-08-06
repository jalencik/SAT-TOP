type IconProps = { className?: string };

function ClockIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M12 7v5l3.5 2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CalculatorIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <rect
        x="4"
        y="3"
        width="16"
        height="18"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M7 7h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M7 12h.01M11 12h.01M15 12h.01M7 16h.01M11 16h.01M15 16h.01"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CommunityIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="8" cy="9" r="3" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="16" cy="9" r="3" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M3 20c.5-3.5 2.8-5.5 5-5.5s4.5 2 5 5.5M11 20c.5-3.5 2.8-5.5 5-5.5s4.5 2 5 5.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RationaleIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <rect
        x="5"
        y="3"
        width="14"
        height="18"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M8.5 12.5l2 2 4.5-5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SortedTrayIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M4 6h7M4 12h10M4 18h4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M17 6l3 3-3 3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SignalIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M5 18v-3M10 18v-6M15 18v-9M20 18v-12"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

const FEATURES = [
  {
    icon: ClockIcon,
    title: "Real-exam-style mocks",
    description:
      "Full-length, timed mocks that mirror the actual Digital SAT — same structure, same pacing.",
  },
  {
    // Was "Built-in calculator" - there is no calculator anywhere in the
    // codebase. Claiming a feature the product does not have is the one
    // marketing mistake that costs trust on the first mock. Replaced with
    // something that is actually true of every question in the bank.
    icon: CalculatorIcon,
    title: "Every question explained",
    description:
      "Every question comes with the official written explanation — so you learn why an answer is right, not just which one it was.",
  },
  {
    icon: CommunityIcon,
    title: "An SAT community",
    description:
      "Practice alongside other Uzbek students preparing for the same exam, not alone.",
  },
  {
    icon: RationaleIcon,
    title: "Official rationales",
    description:
      "Every question shows the official written explanation for the correct answer — never an AI guess.",
  },
  {
    icon: SortedTrayIcon,
    title: "Your mistakes, organized",
    description:
      "Every question you miss is grouped by skill, so you know exactly what to drill next.",
  },
  {
    icon: SignalIcon,
    title: "Built for slow connections",
    description:
      "Loads fast on any phone, so a weak connection never costs you practice time.",
  },
];

export function Features() {
  return (
    <section className="bg-canvas px-6 py-20 sm:px-10 sm:py-28 lg:px-16">
      <div className="mx-auto max-w-5xl">
        <p className="font-heading text-sm font-semibold uppercase tracking-wide text-text-3">
          Features
        </p>
        <h2 className="mt-4 max-w-2xl font-heading text-3xl font-semibold leading-tight text-text sm:text-4xl">
          What you actually get.
        </h2>

        <div className="mt-12 grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, description }) => (
            <div key={title} className="flex gap-4">
              <Icon className="h-7 w-7 shrink-0 text-blue" />
              <div>
                <h3 className="font-heading text-lg font-semibold text-text">
                  {title}
                </h3>
                <p className="mt-2 text-base leading-7 text-text-2">
                  {description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
