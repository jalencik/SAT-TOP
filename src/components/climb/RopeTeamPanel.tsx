import { ClimberFigure } from "@/components/climb/ClimberFigure";
import type { RopeClimber, RopeTeam } from "@/lib/rope-team";
import type { T } from "@/lib/i18n/translate";
import { SITE_URL } from "@/lib/site-url";

// THE ROPE TEAM ON THE 30-DAY PAGE (the owner's pick, Jan 2 2027). Three states:
// no team yet (make one or join with a code), waiting for the friend (the code
// to send), and the two of them on the rope with the days they have both
// practised in a row. Forms post to server actions, so it works without any
// script on the phone.

type Actions = {
  make: () => Promise<void>;
  join: (formData: FormData) => Promise<void>;
  leave: () => Promise<void>;
};

const ERRORS: Record<string, string> = {
  "no-code": "A code is six letters and numbers. Check it and try again.",
  "not-found": "No rope team has that code. Check it with your friend.",
  full: "That rope team already has two climbers.",
  already: "You are already on a rope team.",
  error: "That did not work. Check the internet and try again.",
};

function telegramLink(text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(`${SITE_URL}/app/climb`)}&text=${encodeURIComponent(text)}`;
}

function Climber({ who, t }: { who: RopeClimber; t: T }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
      <ClimberFigure pose={who.practicedToday ? "wave" : "stand"} className="h-20 w-20" />
      <p className="w-full truncate font-semibold text-text">{who.name}</p>
      <p className={`text-sm ${who.practicedToday ? "text-green" : "text-text-2"}`}>
        {who.practicedToday ? t("Today is done") : t("Not yet today")}
      </p>
    </div>
  );
}

export function RopeTeamPanel({
  team,
  t,
  actions,
  prefillCode,
  error,
}: {
  team: RopeTeam;
  t: T;
  actions: Actions;
  prefillCode?: string;
  error?: string;
}) {
  if (team.state === "unavailable") return null;
  const problem = error && ERRORS[error] ? t(ERRORS[error]) : null;

  return (
    <section id="rope" aria-labelledby="rope-title" className="mt-9 rounded-card bg-surface p-5 sm:p-7">
      <h2 id="rope-title" className="font-heading text-lg font-semibold text-text">
        {t("Rope team")}
      </h2>

      {team.state === "none" && (
        <>
          <p className="mt-2 max-w-2xl text-text-2">
            {t(
              "Tie a rope with one friend. You both practice every day and see each other here. Miss a day and your days together start again."
            )}
          </p>
          <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-end">
            <form action={actions.make}>
              <button
                type="submit"
                className="flex min-h-12 w-full items-center justify-center rounded-control bg-blue-button px-5 font-semibold text-on-accent hover:brightness-110 md:w-auto"
              >
                {t("Make a rope team")}
              </button>
            </form>
            <form action={actions.join} className="flex flex-1 flex-col gap-2 md:max-w-sm">
              <label htmlFor="rope-code" className="text-sm text-text-2">
                {t("Got a code from a friend?")}
              </label>
              <div className="flex gap-2">
                <input
                  id="rope-code"
                  name="code"
                  defaultValue={prefillCode}
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={8}
                  size={6}
                  placeholder="ABC234"
                  className="min-h-12 w-full min-w-0 flex-1 rounded-control border border-input-border bg-canvas px-3 font-heading tracking-[0.2em] text-text uppercase"
                />
                <button
                  type="submit"
                  className="min-h-12 shrink-0 rounded-control bg-lift px-5 font-semibold text-text hover:brightness-110"
                >
                  {t("Join")}
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      {team.state === "waiting" && (
        <>
          <p className="mt-2 max-w-2xl text-text-2">
            {t("Send this code to one friend. Once they join, you climb together.")}
          </p>
          <p className="mt-4 font-heading text-4xl font-semibold tracking-[0.25em] text-text">{team.code}</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <a
              href={telegramLink(t("Let's climb to our SAT score together on SAT TOP. My rope team code: {code}", { code: team.code }))}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 items-center justify-center rounded-control bg-blue-button px-5 font-semibold text-on-accent hover:brightness-110"
            >
              {t("Send on Telegram")}
            </a>
            <form action={actions.leave}>
              <button type="submit" className="min-h-12 w-full rounded-control px-4 text-text-2 underline underline-offset-4 hover:text-text sm:w-auto">
                {t("Untie the rope")}
              </button>
            </form>
          </div>
        </>
      )}

      {team.state === "full" && (
        <>
          <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <Climber who={team.me} t={t} />
            <div className="flex flex-col items-center text-center">
              <p className="font-heading text-4xl font-semibold text-blue">{team.together}</p>
              <p className="max-w-[9rem] text-sm text-text-2">{t("days in a row together")}</p>
            </div>
            <Climber who={team.partner} t={t} />
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            {!team.partner.practicedToday && (
              <a
                href={telegramLink(t("Today's SAT practice is waiting for you on our rope team."))}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-center rounded-control bg-lift px-5 font-semibold text-text hover:brightness-110"
              >
                {t("Remind {name} on Telegram", { name: team.partner.name })}
              </a>
            )}
            <form action={actions.leave} className="sm:ml-auto">
              <button type="submit" className="min-h-12 w-full rounded-control px-4 text-text-2 underline underline-offset-4 hover:text-text sm:w-auto">
                {t("Untie the rope")}
              </button>
            </form>
          </div>
        </>
      )}

      {problem && (
        <p role="alert" className="mt-4 text-sm text-red">
          {problem}
        </p>
      )}
    </section>
  );
}
