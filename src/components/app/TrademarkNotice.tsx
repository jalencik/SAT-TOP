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
export const TRADEMARK_NOTICE =
  "SAT is a trademark registered by the College Board, which is not affiliated with, and does not endorse, this website.";

export function TrademarkNotice({ className = "" }: { className?: string }) {
  return (
    // text-3 and text-xs: present and readable, but it must never compete with
    // the section cards it sits under.
    <p className={`text-xs leading-5 text-text-3 ${className}`}>{TRADEMARK_NOTICE}</p>
  );
}
