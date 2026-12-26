import { StartLink } from "@/components/landing/StartLink";
import { SummitEnd } from "@/components/landing/SummitEnd";

// THE END OF THE WAY: the mountain the page began under, with the climber on
// the summit. The title is the founder's own.
//
// NO HEADCOUNT AND NO SCORE IN THE WORDS. "Join thousands of students climbing
// toward 1500+" was wrong twice over: fifteen students have sat the exam with
// us so far, and not every mentor on this page is past 1500. truth.test.ts keeps
// typed scores out of here.
export function FinalCta() {
  return (
    <SummitEnd
      title="Start the climb today."
      climber="You, test day"
      flag="Your target score"
      actions={<StartLink>Start practicing free</StartLink>}
    >
      Create a free account and begin with the question bank, released past papers and full-length mocks. No
      card is required.
    </SummitEnd>
  );
}
