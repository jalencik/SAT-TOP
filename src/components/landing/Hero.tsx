import { buildTelegramLink } from "@/lib/landing-data";

export function MountainMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 100"
      className={className}
      role="img"
      aria-label="SAT TOP mountain mark"
    >
      <path
        d="M2 92 L38 30 L54 56 L66 38 L118 92 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx="66" cy="24" r="5" className="fill-yellow" />
    </svg>
  );
}

export function Hero() {
  const communityMessage = buildTelegramLink(
    "Salom! SAT TOP jamoasiga qo'shilmoqchiman.",
  );

  return (
    <section className="bg-canvas px-6 pt-16 pb-20 sm:px-10 sm:pt-24 sm:pb-28 lg:px-16">
      <div className="mx-auto max-w-5xl">
        <MountainMark className="h-14 w-auto text-text sm:h-20" />

        <h1 className="mt-8 max-w-3xl font-heading text-4xl font-semibold leading-[1.1] text-text sm:text-5xl lg:text-6xl">
          Reach your Summit with SAT TOP Community.
        </h1>

        <p className="mt-6 max-w-xl text-lg leading-8 text-text-2">
          Real-exam-style mocks, the official explanation for every question, and
          an SAT community — built for the way you actually study.
        </p>

        <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center">
          <a
            href={communityMessage}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center justify-center rounded-[2px] bg-blue-button px-6 py-3 text-base font-medium text-on-accent hover:brightness-110"
          >
            Join the community
          </a>
          <a
            href="#results"
            className="flex min-h-[44px] items-center justify-center rounded-[2px] border border-divider px-6 py-3 text-base font-medium text-text hover:border-input-border"
          >
            See real results
          </a>
        </div>
      </div>
    </section>
  );
}
