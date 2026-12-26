import { getMyCommunityStatus, listMessages } from "@/lib/community";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { BackLink } from "@/components/app/BackLink";
import { CommunityChat } from "@/components/community/CommunityChat";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Community") };
}

// One shared room for every signed-in role - students and staff alike (a
// confirmed product decision, not a gap). canModerate mirrors community.ts's
// own STAFF_ROLES set (developer/owner/math_mentor/english_mentor), which is
// exactly isStaffRole(): every non-student role.
//
// ONE WAVE OF READS. The profile used to be awaited on its own before the room
// was read, which put a full round trip in front of the messages for no
// reason: nothing the two community reads do depends on it. listMessages and
// getMyCommunityStatus identify the caller through getCurrentUserId (Clerk's
// auth(), verified locally), never through the profile row, and the profile is
// only used below to decide canModerate. Nor is there an ordering hazard on a
// first sign-in, when syncCurrentProfile is the call that creates the row: a
// student with no profile row yet has no messages of their own to hydrate. In
// practice the call is also already in flight - it is React-cache()d and the
// /app layout makes the same one for the sidebar - so running it alongside
// the room costs nothing and waiting for it before the room cost a trip.
export default async function CommunityPage() {
  const [profile, messages, status, t] = await Promise.all([
    syncCurrentProfile(),
    listMessages(),
    getMyCommunityStatus(),
    getT(),
  ]);
  const canModerate = isStaffRole(profile.role);

  return (
    // THE WHOLE SCREEN IS ONE FIXED-HEIGHT COLUMN, and only the message list
    // inside it scrolls.
    //
    // This page used to be an ordinary document: heading, then messages, then
    // composer, all of it growing downwards until the app shell's <main>
    // (`flex-1 overflow-y-auto`) scrolled the lot. So scrolling the room
    // scrolled the title and the Back link off the top - the owner's report.
    // A chat never does that.
    //
    // min-h-0 + flex-1 is what makes the difference: <main> has a definite
    // height, flex-1 hands all of it to this column, and min-h-0 lets the
    // column shrink below its own content so the scroll region is the list
    // rather than the page. Without min-h-0 a flex item refuses to go below
    // its content height and the overflow escapes upwards to <main> again.
    //
    // No py- here on purpose: <main>'s box already stops at the top of the
    // fixed mobile tab bar (the shell's `pb-14 md:pb-0`), so filling this
    // column exactly is what keeps the composer clear of that bar without
    // this screen having to know the bar's height.
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
      {/* shrink-0 so the header keeps its height when the list below it is
          asked to give room back - a flex item shrinks before it scrolls,
          and a squashed 30px header is the same bug as a header that scrolls
          away. Opaque bg-canvas because messages pass directly under it. */}
      {/* gap-3 rather than gap-2: BackLink carries -mx-2, so 8px of any gap is
          swallowed cancelling its own tap-target padding. px-3 sm:px-4 is the
          list's own side space, so the arrow stands over the messages. */}
      <header className="flex shrink-0 items-center gap-3 border-b border-divider bg-canvas px-3 py-1.5 sm:px-4 sm:py-2">
        <BackLink href="/app" />
        {/* min-w-0 is what lets the two truncates below actually truncate:
            a flex item's default min-width is its content, so a long name or
            sentence would otherwise widen the header instead of clipping. */}
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading text-lg font-semibold text-text">{t("Community")}</h1>
          {/* Shortened from a full sentence to a channel subtitle. At 375px,
              minus the Back control, this line has ~290px - the old copy
              ("One shared room for every SAT TOP student and staff member.")
              needed roughly 370px and would have been cut mid-word on every
              phone in the audience. */}
          <p className="truncate text-sm text-text-2">{t("One shared room for students and staff.")}</p>
        </div>
      </header>

      <CommunityChat messages={messages} status={status} canModerate={canModerate} />
    </div>
  );
}
