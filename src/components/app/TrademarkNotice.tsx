// The College Board trademark attribution, in one place.
//
// It is a single component rather than a line of copy pasted under each card
// specifically so the wording cannot drift: this is a legal notice, and two
// screens carrying two slightly different versions of it is worse than one
// screen carrying none. Change the sentence here and every screen follows.
//
// The wording is the standard form used across SAT prep sites - it names the
// mark, names the owner, and disclaims both affiliation and endorsement in one
// sentence.
import { getT } from "@/lib/i18n/server";

export const TRADEMARK_NOTICE =
  "SAT is a trademark registered by the College Board, which is not affiliated with, and does not endorse, this website.";

// A server component: every screen that shows it is a server page. In Uzbek
// the same sentence comes from the table, so the wording still has one place.
export async function TrademarkNotice({ className = "" }: { className?: string }) {
  const t = await getT();
  return (
    // text-3 and text-xs: present and readable, but it must never compete with
    // the section cards it sits under.
    //
    // max-w-[34em]: the CAP IS ON THE TEXT, and it is in em rather than px or
    // a max-w-* step on purpose.
    //
    // This sentence is 117 characters. Measured at 12px Onest it is 645px of
    // ink, so it fits on ONE line in any container wider than that and ran as
    // a single 117-character line on /app/question-bank and /app/past-papers,
    // and 109 + 8 inside the max-w-2xl column on a past paper. A max-w-2xl
    // (672px) cap changes none of that - the line already fits - which is the
    // trap: capping the CONTAINER does nothing until the container is
    // narrower than the line.
    //
    // 34em is 34 x the element's own font size, so it caps the measure in
    // characters no matter what size the notice is set at: at 12px it is
    // 408px, and this sentence breaks 65 + 52 characters. At 375px the
    // column is already narrower than the cap, so nothing about the phone
    // layout changes. Wrapping it in a bordered box instead would only
    // shorten the border.
    <p className={`max-w-[34em] text-xs leading-5 text-text-3 ${className}`}>
      {t(TRADEMARK_NOTICE)}
    </p>
  );
}
