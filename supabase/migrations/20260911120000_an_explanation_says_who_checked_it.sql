-- AN EXPLANATION NOW CARRIES ITS OWN AUDIT TRAIL.
--
-- The first pipeline drafted an explanation and validated it mechanically:
-- is the quote really in the passage, does it cite a line number, is it long
-- enough. Those checks are necessary and they are not sufficient. They cannot
-- tell whether an explanation actually TEACHES, and they cannot catch a claim
-- that is fluent, grounded, and wrong.
--
-- The owner asked for an editorial pipeline instead of a generator, and he is
-- right. Three roles, and nothing reaches a student unless all three agree:
--
--   SOLVER    - works the question from the passage BEFORE seeing any
--               explanation, and records the answer it reached. The official
--               key is immutable: if the solver disagrees with it, that is
--               never a reason to change the key, and always a reason to
--               refuse to publish. A disagreement means the question is
--               subtle, or our data is wrong, and either way a student should
--               not be told a confident story about it.
--   REVIEWER  - is told to ASSUME the draft contains a subtle error and to
--               find the strongest reason it is wrong. Not "check whether
--               this is correct" - a model asked that way agrees with itself.
--   EDITOR    - asks the only question that matters to a student: would this
--               teach me why the answer is right, or does it just restate it?
--
-- WHY THESE COLUMNS EXIST RATHER THAN A PASS/FAIL FLAG. When an explanation
-- is wrong six months from now, the useful question is not "did it pass" but
-- "which role missed it, and what did the others say at the time". A bare
-- boolean cannot answer that; these can.

alter table public.past_paper_explanations
  -- "What the SAT is testing": the one transferable lesson, so the student
  -- gains something for the NEXT question of this type rather than only this
  -- one. The owner's point, and the most valuable part of the structure.
  add column if not exists lesson_html text,

  -- The answer the solver reached on its own, before it saw the key or wrote
  -- anything. Stored even when it agrees, because "agreed" is only meaningful
  -- if the disagreements are visible beside it.
  add column if not exists solver_answer text,

  -- green  - solver agreed with the key, reviewer found nothing, editor passed
  -- yellow - one role objected; kept for a human to read, never shown
  -- red    - contradiction, unsupported claim, or solver/key disagreement
  add column if not exists confidence text,

  -- What the reviewer attacked and what the editor changed, in plain prose.
  add column if not exists review_notes text,

  -- v1 = the single-pass generator. v2 = solver/reviewer/editor. Lets a
  -- re-audit find every row written by the weaker pipeline in one query,
  -- which is exactly what the owner asked for.
  add column if not exists pipeline text not null default 'v1';

alter table public.past_paper_explanations
  drop constraint if exists past_paper_explanations_confidence_known;

alter table public.past_paper_explanations
  add constraint past_paper_explanations_confidence_known
  check (confidence is null or confidence in ('green', 'yellow', 'red'));

-- ONLY GREEN IS EVER SHOWN TO A STUDENT, and the database says so rather than
-- trusting every future reader to remember. A yellow or red row is kept
-- deliberately - it is the record of something that needed a human - but the
-- reader must ask for it.
create or replace view public.past_paper_explanations_publishable as
  select *
    from public.past_paper_explanations
   where pipeline = 'v1' or confidence = 'green';

comment on view public.past_paper_explanations_publishable is
  'The explanations a student may see. v2 rows must be green; v1 rows predate the confidence states and are governed by their own validator. Read this, not the table, from the app.';

create index if not exists past_paper_explanations_pipeline_idx
  on public.past_paper_explanations (pipeline, confidence);
