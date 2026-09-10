"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { AnswerChoiceList } from "@/components/practice/AnswerChoiceList";
import type { PastPaperSubject } from "@/lib/past-paper-subject";
import { parseRationale } from "@/lib/rationale-parse";
import {
  SAT_TOP_BADGE_LABEL,
  SAT_TOP_BADGE_NOTE,
  SOURCE_PAPER_HEADING,
  type SatTopExplanation,
} from "@/lib/paper-explanations";

// THE PAPER SAT READING SURFACE.
//
// The owner's correction, twice: "it should look like a real paper sat
// atmosphere... on the left side should be passage like in a real past paper
// sat format, and on the right side its gonna be question which they should be
// scrolled down".
//
// What was wrong before: this screen PAGINATED. One question at a time behind
// a row of numbered buttons, Previous/Next at the bottom. That is a Bluebook
// idea, and these are not Bluebook items - they are the 2017-2020 paper test,
// where the printed page says "Questions 1-10 are based on the following
// passage" and all ten sit under each other. A student answering question 4
// on paper can see 3 and 5 without asking permission, and question 4 is
// routinely "which choice provides the best evidence for the answer to the
// previous question" - which is close to unanswerable when the previous
// question is behind a button.
//
// So: the passage is rendered ONCE on the left, and every question that
// belongs to it is stacked on the right in a column the student scrolls.
//
// WHY A GROUP RATHER THAN A SECTION. Measured against the live bank before
// building this: every Reading section has exactly ONE distinct stimulus
// across its 10-11 questions - except 2017-05-usa-reading-p2, which has 20
// questions and TWO (a paired-passage sitting). Assuming one passage per
// section would have silently shown the first passage above the second
// passage's questions. The runner groups by passage and hands one group here.
//
// Math sections carry no stimulus at all (max stimulus length is 0 across all
// three math sections, 58 questions each), so passageHtml is null for them and
// this renders the single scrolling column the printed math section actually
// is - see the layout note on `hasPassage` below.

// IS THERE A QUESTION TO PRINT ABOVE THE CHOICES, OR ONLY THE CHOICES?
//
// Decided from the stem itself rather than carried down as a flag, because the
// slot already holds it and a flag is one more thing that can disagree with
// the data it describes.
//
// Emptiness is judged on the TEXT, not the markup: a stem of "<p></p>" is
// empty and would otherwise count as present. But markup that IS the content -
// an equation, a figure - counts even with no text of its own, which is why
// this asks about those tags before stripping them.
//
// THIS LINE HELD A RAW 0x08 BYTE WHERE \b WAS MEANT, so the regex below
// asked for a literal backspace after <img, and the figure exception could
// never fire once in the life of the product. It is invisible in every
// editor and in every diff. The only reason it is now impossible to
// reintroduce is that tests/paper-explanations.test.ts reads this file as
// bytes and fails on any control character, and RUNS this function against a
// figure-only stem.
//
// Deliberately a module-scope declaration whose types are in the signature
// and nowhere in its body, for the same reason passageIsReadable below is:
// a "use client" component cannot be imported under --conditions=react-server,
// so the tests lift this function out of the source and execute it.
function stemIsPresent(html: string): boolean {
  if (!html) return false;
  if (/<(?:img|math|svg|table)\b/i.test(html)) return true;
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim().length > 0;
}

// IS THIS STIMULUS SOMETHING A STUDENT CAN READ, OR A NOTE THE IMPORTER LEFT?
//
// Nine live rows - 2017-05-usa-reading-p2-012 through -020 - carry the ten
// characters "SAME_AS_P2" as their entire stimulus, and this screen printed
// them: one line of text, centred in the passage pane, under the heading
// "Questions 12-20 are based on the following passage." Nine questions asking
// what "faculties" means in line 20 sat under it with no passage and no line
// numbers to work from.
//
// The rows themselves are a data repair and are being made elsewhere. This is
// the renderer's half, and per CLAUDE.md #8 the renderer is the part that has
// to stop presenting a placeholder as a passage - whatever the next one is
// called.
//
// SO THE TEST IS A LENGTH FLOOR, NOT THE STRING. Measured over every stimulus
// in scripts/data - 397 of them across the Reading and Writing bank - the
// SHORTEST real passage is 2,487 characters of text, and the nine placeholders
// are the only stimuli under 300 characters anywhere in the live table. A floor
// of 200 sits twelve times below the smallest real passage and above every
// placeholder, which is the margin that keeps this from ever suppressing
// something a student was supposed to read. A figure counts as a passage even
// with no words of its own, the same exception stemIsPresent makes.
//
// Deliberately a module-scope function whose types are in the signature and
// nowhere in its body: tests/paper-mode-phone.test.ts lifts it out of this file
// and RUNS it against the whole import bank, because a "use client" component
// cannot be imported under --conditions=react-server.
function passageIsReadable(html: string): boolean {
  if (/<(?:img|math|svg|table)/i.test(html)) return true;
  const text = html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim();
  return text.length >= 200;
}

export type PaperQuestionSlot = {
  id: string;
  position: number;
  choices: { label: string; html: string }[] | null;
  correctAnswer: string;
  rationaleHtml: string;
  // Needed by parseRationale, which quotes the sentence of the question each
  // step is working on.
  stemHtml: string;
  selectedChoice: string | null;
  isCorrect: boolean | null;
  checked: boolean;
  // Every option tried and missed on this question, so the board narrows as
  // the student works instead of resetting on each new pick.
  wrongChoices: Set<string>;
  // They asked to be shown, rather than working it out. Kept apart from
  // `solved` so the screen never congratulates somebody for pressing a button.
  gaveUp: boolean;
  solved: boolean;
  eliminated: Set<string>;
  // Set when an answer did not reach the server. Per question, because a
  // whole passage group is on screen here at once.
  saveFailed: boolean;
  // SAT TOP'S OWN EXPLANATION, WHEN THERE IS ONE - AND IT IS NEVER THE
  // SOURCE PAPER'S.
  //
  // A separate row in past_paper_explanations, keyed to this question, whose
  // `provenance` column can only ever say sat_top_*. It is drawn UNDER the
  // source paper's own explanation, behind a badge that says who wrote it,
  // and it can never take the source paper's words off the screen - see
  // PaperExplanation at the foot of this file.
  //
  // Optional because the row is loaded per section and most questions will
  // not have one until the backfill has run for them
  // (scripts/generate-paper-explanations.ts).
  satTop?: SatTopExplanation | null;
  // A grid-in whose Check has been pressed and whose verdict has not come back
  // yet. Multiple choice is judged on the client, so only this answer type can
  // be waiting on anything - and it was waiting with nothing on screen to say
  // so. See the Check button below.
  checking: boolean;
};


export function PaperSectionView({
  passageHtml,
  questions,
  eliminateVisible,
  defaultSplitPercent = 55,
  renderPassage,
  subject,
  renderStem,
  onPick,
  onSprChange,
  onSprBlur,
  sprValueFor,
  onToggleEliminate,
  onCheck,
  onShowAnswer,
  headerBar,
  notesPanel,
}: {
  subject: PastPaperSubject;
  passageHtml: string | null;
  questions: PaperQuestionSlot[];
  eliminateVisible: boolean;
  defaultSplitPercent?: number;
  renderPassage: (html: string) => ReactNode;
  renderStem: (questionId: string) => ReactNode;
  onPick: (questionId: string, label: string) => void;
  onSprChange: (questionId: string, value: string) => void;
  // Leaving the box is what saves it. See PastPaperRunner.flushDraft for why
  // this exists and why navigation alone was not enough.
  onSprBlur: (questionId: string) => void;
  sprValueFor: (questionId: string) => string;
  onToggleEliminate: (questionId: string, label: string) => void;
  onCheck: (questionId: string) => void;
  onShowAnswer: (questionId: string) => void;
  headerBar?: ReactNode;
  notesPanel?: ReactNode;
}) {
  // A stimulus that is not readable is NOT a passage, and the layout follows
  // from that: an unreadable one takes the single-column branch, so the
  // student gets the questions and an honest sentence rather than a 55%-wide
  // pane holding an import placeholder.
  const hasStimulus = Boolean(passageHtml);
  const passageMissing = hasStimulus && !passageIsReadable(passageHtml!);
  const hasPassage = hasStimulus && !passageMissing;
  // THE DIRECTIONS ARE FORMALITY, AND ON A PHONE THEY WERE THE WHOLE SCREEN.
  //
  // Measured at 375x667 against the live stylesheet: this block is 261.3px of
  // a 667px screen, 168px of which is the directions paragraph alone. The
  // owner asked for "these kind of formality things" and they stay - but below
  // md the paragraph opens on a tap instead of standing between the student
  // and the first word of the passage every time they open a section.
  //
  // Collapsed by default below md and ALWAYS open from md up, which is why the
  // open state only has to hide, never show: `hidden md:block`. A `<details>`
  // could not do that - its openness cannot vary by viewport without script.
  const [directionsOpen, setDirectionsOpen] = useState(false);
  // THE SPLIT IS FIXED. It used to be a draggable separator.
  //
  // The owner's instruction: "that line in the middle should not be
  // draggable". A printed SAT does not let you resize the column, and every
  // pixel of that handle was a 44px-wide grab zone sitting between the passage
  // and the questions, catching swipes meant for the text underneath it.
  //
  // defaultSplitPercent stays a prop because the split still needs a value and
  // callers still choose it; it is simply no longer a starting point that the
  // student can move away from.

  // A NUMBER MARKED IN THE PASSAGE THAT NO QUESTION ON SCREEN ANSWERS TO.
  //
  // Readers were told to drop a question they could not transcribe rather than
  // guess at it, which is right - 18 across the whole paper bank are missing
  // for that reason, most of them because they depend on a graph the source
  // could not give up. But the PASSAGE still carries their marks, because the
  // passage is transcribed whole. So 2017-01 Writing passage 1 paints a blue
  // chip reading 5 over underlined words, and there is no question 5 anywhere
  // on the screen. A student hunts for it, does not find it, and cannot tell
  // whether the paper skips that number or the app lost their question.
  //
  // Computed here rather than cleaned out of the data, per CLAUDE.md #8: the
  // passage is faithful and the renderer is what was wrong. The marks stay
  // where the printed page puts them - a student comparing against a real
  // paper should find the same numbering - but they are drawn as absent, and
  // the directions say plainly which ones are not here.
  const markedInPassage = [
    ...(passageHtml ?? "").matchAll(/<span class="q-num">\s*(\d+)\s*<\/span>/g),
  ].map((m) => Number(m[1]));
  const present = new Set(questions.map((q) => q.position));
  const absent = markedInPassage.filter((n) => !present.has(n));
  // Rewritten before the passage is handed to renderPassage, so the marker
  // carries its own state rather than needing the renderer to know about it.
  const passageForDisplay =
    absent.length === 0
      ? passageHtml
      : (passageHtml ?? "").replace(
          /<span class="q-num">\s*(\d+)\s*<\/span>/g,
          (whole, digits) =>
            present.has(Number(digits))
              ? whole
              : `<span class="q-num q-num-absent" title="Question ${digits} is not included">${digits}</span>`
        );

  // "Questions 1-10", taken from the questions actually on screen rather than
  // hardcoded - a paired-passage sitting carries twenty, and one section runs
  // 11 rather than 10. Null when there are none, so the line is not drawn
  // saying "Questions -".
  const questionRange =
    questions.length === 0
      ? null
      : questions.length === 1
        ? `${questions[0].position}`
        : `${questions[0].position}-${questions[questions.length - 1].position}`;
  const questionColumn = (
    <div className="flex flex-col gap-5">
      {questions.map((q) => (
        <article
          key={q.id}
          id={`paper-question-${q.position}`}
          aria-label={`Question ${q.position}`}
          className="scroll-mt-4 rounded-[2px] border border-divider bg-canvas p-4 sm:p-5"
        >
          {/* The number in a filled chip, the way the printed paper prints it
              at the head of each question - not "QUESTION 4 OF 10", which is
              pagination language for a screen that no longer paginates. */}
          <div className="flex items-center gap-3">
            {/* THE NUMBER BOX AND THE RULE.
                The printed paper sets each question number in a filled box and
                runs a rule from it to the column edge, which is what makes a
                page of questions scannable - the eye catches the boxes, not the
                prose. Reproduced as a function, not as decoration: a filled
                box, a hairline rule, nothing traced from the page itself.

                tabular-nums and a min-width sized for two digits, so 1, 9, 10
                and 52 all occupy the same box and the stem below never shifts
                sideways between questions. That was the whole point of
                checking 1 / 9 / 10 / 11 / 52 / 58. */}
            {/* BLUE, NOT bg-text, AND FOR TWO REASONS.
                The owner: "in past papers section that icon is white, while
                the background is black, this is bad man". bg-text is #F2F4F7,
                so on the dark theme this printed a near-white block on a
                near-black page - the brightest thing on the screen, above
                every question, drawing the eye to a number rather than to the
                words. On paper the ink is dark on white and the box reads as
                weight; inverted onto a dark screen the same idea reads as a
                lamp.
                The second reason is the one that matters more. A Writing and
                Language question is unanswerable unless the student connects
                the number on the card to the SAME number marked in the
                passage, and that marker - .prose-question .q-num in
                globals.css - is blue on canvas. They were two different
                colours for one number. Now they match, so the eye can follow
                23 from the question to the words it is about. */}
            <span className="flex h-7 min-w-8 shrink-0 items-center justify-center rounded-[2px] bg-blue px-1.5 font-heading text-xs tabular-nums text-canvas">
              {q.position}
            </span>
            <span aria-hidden className="h-px min-w-4 flex-1 bg-divider" />
            {q.solved ? (
              <span className="text-xs font-medium text-green">Correct</span>
            ) : q.gaveUp ? (
              <span className="text-xs font-medium text-text-3">Answer shown</span>
            ) : q.wrongChoices.size > 0 ? (
              // Says what happened without saying what the answer is. The
              // struck options carry the rest of the message.
              <span className="text-xs font-medium text-red">
                Not quite — try another
              </span>
            ) : null}
          </div>

          {/* THE QUESTION'S NAME, which this screen had no way of saying.
              The question bank prints "Question ID ..." above every stem so a
              student can point at a specific question - in a bug report, to a
              teacher - without having to describe it in words. Past Papers
              needs that more than the bank does, not less: the bank shows one
              question at a time, this column holds ten to fifty-eight at once,
              and "question 4" names a different question in every sitting on
              the catalogue. The id says all of it at once -
              2017-01-usa-reading-p1-004 is the sitting, the passage and the
              number - and Report a problem is two taps away in the header bar
              at the top of this surface.

              It is also the ONLY per-question fact this table has beyond the
              number. past_paper_questions holds id, section_id, position,
              stem_html, choices, correct_answer, rationale_html and
              stimulus_html, and nothing else - checked against the live
              database on 8 September 2026. There is no difficulty column, no
              domain and no skill, so the bank's "Medium" and
              "Topic ... > ..." lines have no counterpart here and are not
              drawn. A difficulty badge on a question nobody ever graded would
              be the app making a fact up and then teaching a student to plan
              their revision around it. The end-of-section summary already
              refuses to print a domain breakdown for the same reason.

              Same 11px grey as the bank's line, so the two screens read as one
              app, and deliberately not behind Check: the moment a student most
              needs to quote an id is before they answer, when the diagram is
              the thing that looks broken. The id breaks at its own hyphens if
              the column is narrow, so at 320px it wraps to a second line
              instead of pushing the card sideways. */}
          <p className="mt-1.5 text-[11px] text-text-3">Question ID {q.id}</p>

          {/* mt-4, matching every other gap inside this card (the choices, the
              way out, the alert). It was mt-3, which was the one 12px step in
              a card built on 16px ones and left the stem sitting closer to the
              number than the answers sit to the stem.

              MOST WRITING QUESTIONS HAVE NO STEM AT ALL - 101 of the 156
              transcribed. That is faithful: on the printed test the question
              IS the underlined phrase, and the four choices sit directly under
              the number. Rendered unconditionally, those questions each got an
              empty div carrying a 16px margin, so the gap between the number
              and the answers silently doubled on two thirds of the test. */}
          {stemIsPresent(q.stemHtml) ? <div className="mt-4">{renderStem(q.id)}</div> : null}

          {q.choices ? (
            <div className="mt-4">
              <AnswerChoiceList
                // Square, deliberately - this is a printed paper and the owner
                // excluded it from the rounded redesign by name. Stated rather
                // than left to the default so a future change to that default
                // cannot quietly round the booklet.
                surface="paper"
                choices={q.choices}
                selectedChoice={q.selectedChoice}
                eliminated={q.eliminated}
                // Locked once there is nothing left to try: they solved it, or
                // they asked to see it.
                locked={q.solved || q.gaveUp}
                // THE ANSWER APPEARS ONLY WHEN IT IS EARNED OR ASKED FOR.
                // Never on a miss - see the note on the reveal rule in
                // PastPaperRunner.handleCheck.
                revealAnswer={q.solved || q.gaveUp ? q.correctAnswer : null}
                wrongChoices={q.wrongChoices}
                eliminateVisible={eliminateVisible}
                onPick={(label) => onPick(q.id, label)}
                onToggleEliminate={(label) => onToggleEliminate(q.id, label)}
                onCheck={() => onCheck(q.id)}
              />
            </div>
          ) : (
            // Student-produced response. The paper test's grid-in.
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                inputMode="text"
                value={sprValueFor(q.id)}
                disabled={q.checked}
                onChange={(event) => onSprChange(q.id, event.target.value)}
                onBlur={() => onSprBlur(q.id)}
                aria-label={`Your answer to question ${q.position}`}
                className="min-h-11 w-40 rounded-[2px] border border-input-border bg-surface px-3 text-text disabled:opacity-60"
              />
              {!q.checked && (
                // THE PRESS IS ACKNOWLEDGED IN THE SAME FRAME; THE VERDICT IS
                // NOT, AND MUST NOT BE.
                //
                // A grid-in is the one control on this screen that cannot be
                // judged on the client - there is no option list to compare
                // against, so handleCheck awaits the server. That await is a
                // Next server action, queued behind every other in-flight
                // action, and on this screen a blur flush is usually already
                // in front of it: two round trips on Uzbek mobile data with
                // nothing happening on screen. The button sat there, pressable
                // again, looking dead. Multiple choice next to it is instant.
                //
                // So the button reports itself immediately and stops taking
                // presses; the answer is still what the server says it is.
                <button
                  type="button"
                  onClick={() => onCheck(q.id)}
                  disabled={q.checking}
                  aria-busy={q.checking}
                  className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent disabled:opacity-60"
                >
                  {q.checking ? "Checking…" : "Check"}
                </button>
              )}
            </div>
          )}

          {q.saveFailed && (
            // CLAUDE.md rule 5: the answer goes to the server the moment it
            // is given. When it does not, say so - the alternative, which is
            // what shipped, is a highlighted choice the server never received
            // and a summary that counts it wrong later.
            <p role="alert" className="mt-5 rounded-[2px] border border-red/40 bg-red/10 px-4 py-3 text-sm text-red">
              That answer did not save - check your connection and choose again.
            </p>
          )}

          {/* THE WAY OUT FOR SOMEBODY GENUINELY STUCK.
              Offered only after a real attempt has been made and missed, so it
              is a door rather than a shortcut past the thinking. Quiet styling
              on purpose: it should be findable, not tempting. */}
          {!q.solved && !q.gaveUp && q.wrongChoices.size > 0 && (
            <button
              type="button"
              onClick={() => onShowAnswer(q.id)}
              className="mt-4 flex min-h-11 items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:border-input-border hover:text-text"
            >
              Show the answer and explanation
            </button>
          )}

          {q.checked && <PaperExplanation question={q} />}
        </article>
      ))}
    </div>
  );

  // NO PASSAGE (every math section): one column, nothing to put beside it.
  // The printed math section is exactly this - a numbered list you scroll.
  //
  // BELOW md NOTHING HERE SETS A HEIGHT OR A SCROLLER. That is not a
  // simplification, it is the fix: `min-h-0 flex-1 overflow-y-auto` at every
  // width made this a bounded scroller inside a card that was itself a
  // squeezable flex child of a `fixed inset-0` column, and on a 375x667 phone
  // the card measured 1.6px and this scroller 0px. From md up the bounded
  // panes come back, which is what keeps the passage still while the question
  // column moves.
  if (!hasPassage) {
    return (
      <div className="flex flex-col md:min-h-0 md:flex-1">
        {headerBar}
        <div className="p-4 sm:p-5 md:min-h-0 md:flex-1 md:overflow-y-auto">
          <div className="mx-auto w-full max-w-2xl">
            {passageMissing && (
              // SAID PLAINLY, IN THE WORDS THE ABSENT-QUESTION NOTICE ALREADY
              // USES. The alternative shipped for weeks: the pane printed the
              // database's own placeholder as though it were the reading.
              <p className="mb-5 border-l-2 border-divider pl-2.5 text-sm leading-6 text-text-2">
                {questionRange
                  ? `Questions ${questionRange} are based on a passage that could not be read from the source paper, so it is not shown here.`
                  : "These questions are based on a passage that could not be read from the source paper, so it is not shown here."}{" "}
                Anything they quote from it — a line number, a phrase — is not on this screen.
              </p>
            )}
            {notesPanel}
            {questionColumn}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:min-h-0 md:flex-1">
      {headerBar}
      {/* Below md the two panes become one continuous scroll, passage first.
          A 375px phone cannot show two columns of prose, and splitting the
          viewport in half vertically would leave the student reading a
          passage through a letterbox. One scroll is also how the paper reads
          in the hand.

          THAT SENTENCE WAS TRUE OF THE COMMENT AND FALSE OF THE CLASSES. This
          row was `min-h-0 flex-1 overflow-y-auto` at EVERY width, so below md
          it was a bounded scroller inside a card that was itself squeezable -
          and measured at 375x667 with the real production stylesheet, the
          scroller came out at 0px on the majority of the paper bank. Now the
          vertical sizing is md-only and below md this is ordinary block flow:
          the passage runs its full height, the questions follow it, and the
          page - PastPaperRunner's `fixed inset-0 overflow-y-auto` surface -
          is what scrolls. */}
      <div className="flex flex-col md:min-h-0 md:flex-1 md:flex-row md:overflow-hidden">
        {/* The width is handed over as a CSS VARIABLE read by .paper-pane-left
            behind a min-width:48rem media query, not as an inline flexBasis.
            An inline style cannot carry a media query, so `flexBasis: 55%`
            applied at every width - and below md this row is flex-col, where
            flex-basis sets HEIGHT. The passage pane was pinned to 55% of the
            row's height, could not shrink, and had no scroller of its own
            below md, so a 7,600-character passage painted straight down over
            the question column. The comment right above this claimed one
            continuous scroll; that is now actually true.
            QuestionBody solved the identical problem the identical way - see
            .split-pane-left in globals.css. */}
        <div
          className="paper-pane-left border-b border-divider p-4 sm:p-5 md:min-h-0 md:overflow-y-auto md:border-r md:border-b-0"
          style={{ "--paper-split": `${defaultSplitPercent}%` } as CSSProperties}
        >
          <div className="mx-auto w-full max-w-2xl">
            {/* THE FURNITURE OF THE PRINTED TEST, which was missing entirely.
                The owner asked for "these kind of formality things" above the
                reading, with the scan of a real paper attached: a DIRECTIONS
                rule, the directions themselves, then "Questions 1-10 are based
                on the following passage."
                It is not decoration. The directions tell a student the answer
                must come from what the passage states or implies - which is
                the single most common reason a strong reader loses points on
                this section - and the range tells them how much of the test
                this passage is carrying before they start reading it. Both are
                on the paper in front of anyone sitting the real thing. */}
            <div className="mb-5 border-b border-divider pb-4">
              {/* The label and, below md only, the tap that opens the wording.
                  -my-2 keeps the row visually at its old 16px height while the
                  button itself stays a real 44px target (CLAUDE.md rule 6):
                  the negative margin trims what it contributes to the row, not
                  what a thumb can hit. */}
              <div className="flex items-center justify-between gap-3">
                <p className="font-heading text-[11px] font-semibold tracking-[0.14em] text-text-3 uppercase">
                  Directions
                </p>
                <button
                  type="button"
                  onClick={() => setDirectionsOpen((open) => !open)}
                  aria-expanded={directionsOpen}
                  aria-controls="paper-directions"
                  className="-my-2 flex min-h-11 min-w-11 items-center justify-center rounded-[2px] px-2 text-xs font-medium text-text-2 hover:text-text md:hidden"
                >
                  {directionsOpen ? "Hide" : "Show"}
                </button>
              </div>
              {/* TWO TESTS, TWO SETS OF DIRECTIONS.
                  These were the Reading test's directions, hardcoded, back when
                  every passage on this screen was a Reading passage. Left alone,
                  they would now sit above a Writing and Language passage telling
                  a student to answer "based on what is stated or implied" - which
                  is not what that test asks at all, and never mentions the one
                  convention a Writing question cannot be answered without: that
                  the four choices replace an underlined run of words, and that
                  the first of them means leaving it as it is.

                  The Writing wording is this app's own, not the booklet's. It
                  says the same thing in fewer words, for a student reading
                  English as a second language on a phone, and it keeps us from
                  reproducing more of the College Board's page than we already
                  do - see the licensing note in docs. */}
              <div id="paper-directions" className={directionsOpen ? "block" : "hidden md:block"}>
              {subject === "writing" ? (
                <p className="mt-2 text-sm leading-6 text-text-2">
                  Some questions ask you to improve an underlined part of the passage — the
                  numbered box just before an underline says which question it belongs to, and NO
                  CHANGE means the wording is already the best of the four. Other questions point
                  at a numbered place in the passage, or ask about the passage as a whole. A
                  passage or a question may come with a table or graph to weigh as you decide.
                </p>
              ) : (
                <p className="mt-2 text-sm leading-6 text-text-2">
                  Each passage or pair of passages below is followed by a number of questions. After
                  reading each passage or pair, choose the best answer to each question based on what
                  is stated or implied in the passage or passages and in any accompanying graphics
                  (such as a table or graph).
                </p>
              )}
              </div>
              {/* OUTSIDE the collapsible, always. The directions are advice; this
                  is the one sentence a student needs before they start - which
                  of the test's questions this passage is carrying. */}
              {questionRange && (
                <p className="mt-3 text-sm font-medium text-text">
                  Questions {questionRange} are based on the following passage.
                </p>
              )}
            </div>
            {absent.length > 0 && (
              // Said once, under the directions, where a student reads before
              // they start hunting. Not an apology and not an error - the
              // printed paper has these questions and this transcription does
              // not, and saying so is the only honest option.
              <p className="mb-4 border-l-2 border-divider pl-2.5 text-xs leading-5 text-text-3">
                {absent.length === 1
                  ? `Question ${absent[0]} is not included here — it could not be read from the source paper. Its place is still marked in the passage.`
                  : `Questions ${absent.slice(0, -1).join(", ")} and ${absent[absent.length - 1]} are not included here — they could not be read from the source paper. Their places are still marked in the passage.`}
              </p>
            )}
            {renderPassage(passageForDisplay!)}
          </div>
        </div>

        {/* A rule, not a control. Nothing here is focusable or draggable any
            more, so it is aria-hidden: a screen reader gains nothing from
            being told there is a line. Hidden below md, where the two panes
            are one continuous scroll and there is no line to draw. */}
        <div aria-hidden className="hidden w-px shrink-0 bg-divider md:block" />
        <div className="p-4 sm:p-5 md:min-h-0 md:flex-1 md:overflow-y-auto">
          {notesPanel}
          {questionColumn}
        </div>
      </div>
    </div>
  );
}


// WHY EVERY OPTION IS WHAT IT IS, not one undifferentiated paragraph.
//
// The owner's report: "it is just giving me the explanation of just one
// question man, whereas it should have given me why each option is wrong, in a
// robust step by step format."
//
// The material for that was already in the database and simply not being used.
// Measured across all 424 past-paper questions: none has an empty rationale,
// and 187 of them name the choices outright - "Choice A is wrong because the
// passage is not mainly about memories of Precious Auntie. Choice B is wrong
// because there is no surprise visit..." All of it was being dumped into one
// <div> as a wall of prose, so the student had to hunt through a paragraph for
// the sentence about the option they actually picked.
//
// parseRationale already splits exactly this grammar into numbered working and
// per-choice reasons - it is what the question bank's ExplanationPanel has been
// using all along. Past Papers just never called it. Nothing here is generated
// or rewritten: every sentence below is the official rationale's own, cut at
// the sentence boundaries the parser finds.
//
// When the grammar is not there (the other 237), parsed comes back false and
// the whole rationale is rendered untouched. That is the honest fallback -
// better a plain paragraph than invented per-choice reasons.
// ONCE PER QUESTION, NOT ONCE PER KEYSTROKE.
//
// This ran in the render body. A Math section is ONE group of up to 58
// questions, all mounted at once, and the grid-in draft lives in the runner's
// state - so every character a student typed re-rendered all 58 cards and
// re-parsed every rationale already open. Measured on desktop Node, a full
// pass over the real 58-question paper is ~4.4ms of parsing; a low-end Android
// is several times slower, and that is on top of reconciling ~1,800 elements.
//
// The four inputs are all stable across a keystroke: three are strings off the
// row and `choices` is the array the runner passes straight through from
// PastPaperQuestion, so its identity does not change either.
function PaperExplanation({ question }: { question: PaperQuestionSlot }) {
  const parsed = useMemo(
    () =>
      parseRationale({
        rationaleHtml: question.rationaleHtml,
        correctAnswer: question.correctAnswer,
        choiceLabels: question.choices?.map((c) => c.label) ?? [],
        stemHtml: question.stemHtml,
      }),
    [question.rationaleHtml, question.correctAnswer, question.choices, question.stemHtml]
  );

  return (
    <div className="mt-5 border-t border-divider pt-4">
      <p className="font-heading text-sm text-text">Correct answer: {question.correctAnswer}</p>

      {/* WHOSE WORDS THESE ARE, SAID BEFORE THEY ARE READ.
          This block used to carry no attribution at all, and one line inside
          it called the text official. It is not: these explanations were
          transcribed from the source paper PDF, whose own authors describe
          themselves - src/app/app/past-papers/page.tsx records the phrase -
          as "an elite of Sat teachers from the whole world". Heading it
          honestly is what makes the SAT TOP block below readable as a
          different voice rather than more of the same one. */}
      <p className="mt-3 text-xs font-medium tracking-wide text-text-3 uppercase">
        {SOURCE_PAPER_HEADING}
      </p>

      {parsed.parsed ? (
        <>
          {parsed.steps.length > 0 && (
            <ol className="mt-3 flex flex-col gap-3">
              {parsed.steps.map((step) => (
                <li key={step.number} className="flex gap-3">
                  <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-[2px] bg-divider font-heading text-[11px] text-text">
                    {step.number}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text">{step.title}</p>
                    <div
                      className="prose-question mt-1 text-sm text-text-2"
                      dangerouslySetInnerHTML={{ __html: step.bodyHtml }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}

          {parsed.choices.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              <p className="text-xs font-medium tracking-wide text-text-3 uppercase">
                Every option
              </p>
              {parsed.choices.map((choice) => (
                <div
                  key={choice.label}
                  className={`rounded-[2px] border p-3 ${
                    choice.isCorrect ? "border-green/40 bg-green/10" : "border-divider"
                  }`}
                >
                  <p className="flex items-center gap-2 text-sm font-medium text-text">
                    <span
                      className={`flex h-5 min-w-5 items-center justify-center rounded-full text-[11px] ${
                        choice.isCorrect ? "bg-green text-canvas" : "bg-divider text-text-2"
                      }`}
                    >
                      {choice.label}
                    </span>
                    {choice.isCorrect ? "Correct" : "Incorrect"}
                  </p>
                  {choice.reasonHtml ? (
                    <div
                      className="prose-question mt-1.5 text-sm text-text-2"
                      dangerouslySetInnerHTML={{ __html: choice.reasonHtml }}
                    />
                  ) : (
                    // The source paper never singled this option out. Saying so
                    // is the only honest thing here - inventing a reason would
                    // be the app telling a student something nobody wrote. If
                    // SAT TOP has written one, it appears in its own badged
                    // block below, never inside this card.
                    <p className="mt-1.5 text-sm text-text-3">
                      The source paper’s explanation does not discuss this option separately.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div
          className="prose-question mt-2 text-sm text-text-2"
          dangerouslySetInnerHTML={{ __html: question.rationaleHtml }}
        />
      )}

      {/* ADDED TO THE ABOVE, NEVER INSTEAD OF IT.
          Everything the source paper wrote has already been drawn by the
          time this line is reached, and nothing below can reach back up and
          change it: the block takes a SatTopExplanation and has no way to
          name question.rationaleHtml at all. That is the owner's rule
          expressed as a type rather than as a promise. */}
      {question.satTop ? <SatTopExplanationBlock explanation={question.satTop} /> : null}
    </div>
  );
}


// WORDS SAT TOP WROTE, AND A BADGE THAT SAYS SO.
//
// The owner's standing instruction: never present a generated or re-written
// explanation as official, as College Board wording, or as source wording.
// So a student has to be able to tell the two apart WITHOUT reading - by
// skimming, on a 375px phone, at eleven at night.
//
// Four things do that at once, and they are deliberately redundant:
//   * the block is boxed and tinted, so it is visibly a different object
//     from the source paper's text above it rather than a continuation;
//   * a filled SAT TOP chip sits at its top left, which is the first thing
//     the eye lands on inside the box;
//   * beside the chip, in words, who wrote this and who did not;
//   * the region is labelled for a screen reader too, so the distinction
//     survives for a student who never sees the box or the chip.
//
// Blue, not yellow: CLAUDE.md allows yellow at most twice per screen and
// this column can hold fifty-eight questions. Blue is already this screen's
// structural colour - the question-number chip and the passage's own
// question markers are both blue - so a blue chip reads as part of the app's
// own furniture, which is exactly what this is.
//
// IT TAKES A ROW, NOT A STRING. The parameter type is SatTopExplanation,
// whose provenance can only ever be a sat_top_* value (the table's check
// constraint says so in SQL, src/lib/paper-explanations.ts says so in
// TypeScript). There is no argument you can pass this function that makes it
// print the source paper's words under a SAT TOP badge.
function SatTopExplanationBlock({ explanation }: { explanation: SatTopExplanation }) {
  return (
    <section
      aria-label="Explanation written by SAT TOP"
      className="mt-5 rounded-[2px] border border-blue/40 bg-blue/5 p-3 sm:p-4"
    >
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className="rounded-[2px] bg-blue px-1.5 py-0.5 font-heading text-[10px] tracking-[0.12em] text-canvas uppercase"
        >
          {SAT_TOP_BADGE_LABEL}
        </span>
        <span className="text-xs leading-5 text-text-2">{SAT_TOP_BADGE_NOTE}</span>
      </p>

      {/* THE PRINTED PAPER'S QUESTION NUMBER, TRANSLATED.
          "Select A - explained in detail under question 29", on a screen
          showing questions 1 to 10. First in the block because a student who
          has just read that sentence is already hunting for a number that is
          not there. */}
      {explanation.crossReferenceHtml ? (
        <div
          className="prose-question mt-3 text-sm text-text-2"
          dangerouslySetInnerHTML={{ __html: explanation.crossReferenceHtml }}
        />
      ) : null}

      {explanation.summaryHtml ? (
        <div
          className="prose-question mt-3 text-sm text-text-2"
          dangerouslySetInnerHTML={{ __html: explanation.summaryHtml }}
        />
      ) : null}

      {/* THE THING THE OWNER ASKED FOR AND NEVER GOT ON THIS SCREEN:
          "it doesn't include why one choice is correct or incorrect".
          Either every option printed on the card gets a reason or none does -
          validateSatTopExplanation refuses a partial set, because a student
          who picked the one option nobody explained is exactly the student
          this layer exists for. */}
      {explanation.choices.length > 0 ? (
        <div className="mt-4 flex flex-col gap-2">
          <p className="text-xs font-medium tracking-wide text-text-3 uppercase">Every option</p>
          {explanation.choices.map((choice) => (
            <div
              key={choice.label}
              className={`rounded-[2px] border p-3 ${
                choice.isCorrect ? "border-green/40 bg-green/10" : "border-divider"
              }`}
            >
              <p className="flex items-center gap-2 text-sm font-medium text-text">
                <span
                  className={`flex h-5 min-w-5 items-center justify-center rounded-full text-[11px] ${
                    choice.isCorrect ? "bg-green text-canvas" : "bg-divider text-text-2"
                  }`}
                >
                  {choice.label}
                </span>
                {choice.isCorrect ? "Correct" : "Incorrect"}
              </p>
              <div
                className="prose-question mt-1.5 text-sm text-text-2"
                dangerouslySetInnerHTML={{ __html: choice.reasonHtml }}
              />
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
