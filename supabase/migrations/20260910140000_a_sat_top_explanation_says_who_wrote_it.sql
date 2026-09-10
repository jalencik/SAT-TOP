-- WHERE SAT TOP'S OWN PAST-PAPER EXPLANATIONS LIVE, AND WHY THEY LIVE APART.
--
-- The owner's standing instruction, verbatim: never present a generated or
-- re-written explanation as official, as College Board wording, or as source
-- wording, and do NOT alter the source paper's explanation content.
--
-- The single most important thing about this migration is what it does NOT do.
-- It does not add a column to public.past_paper_questions, and it does not
-- touch that table at all. Everything SAT TOP writes about a past-paper
-- question goes into a SEPARATE table pointing at it. So "could the generator
-- overwrite the paper's own explanation?" is not a question about anybody's
-- care or about a code review - there is no column here that it could be
-- written into. The guarantee is the shape of the schema.
--
-- WHY 490 OF 571 QUESTIONS NEED THIS AT ALL. Measured against the live table
-- on 2026-09-10: the per-option cards on the Past Papers screen render for 91
-- Math questions and for none of the 397 English ones, Writing explanations run
-- a median of 26 words, and eighteen carry the signature of machine
-- translation. A fifteen-year-old who gets a Writing question wrong today can
-- read, in full, "Fixed match. Correlate with is about something."
--
-- WHAT A ROW HERE IS ALLOWED TO BE. An ADDITION, never a replacement. The
-- screen draws the source paper's explanation first, headed as the source
-- paper's, and then this underneath it behind a SAT TOP badge - so a student
-- can always tell which words came from where.

create table if not exists public.past_paper_explanations (
  -- One SAT TOP explanation per question, and the question has to exist. The
  -- cascade is right: if a question is ever removed from the bank (nine
  -- placeholder rows were, on 2026-09-10), the note written about it should go
  -- with it rather than linger pointing at nothing.
  question_id text primary key references public.past_paper_questions (id) on delete cascade,

  -- WHO WROTE THIS ROW. Stored, required, and checked - never inferred.
  --
  -- The obvious alternative is provenance by inference: "the paper's text is
  -- the one in the other table, so anything here must be ours". That reads
  -- fine today and goes wrong the first time somebody backfills, copies a row,
  -- or adds a third source, and the failure mode is the exact thing the owner
  -- forbade - our words shown as the paper's. So it is a value, and the
  -- vocabulary the database will accept contains nothing but sat_top_ values.
  -- There is no way to store a row in this table that claims to be the source
  -- paper's, however the row was written.
  --
  --   sat_top_ai_draft - drafted by the model chain in src/lib/groq.ts from
  --                      the source paper's own explanation, then validated by
  --                      validateSatTopExplanation in src/lib/paper-explanations.ts.
  --   sat_top_editor   - written by this codebase, no model involved. The
  --                      cross-reference notes are these: arithmetic over the
  --                      paper's own question numbering.
  --
  -- src/lib/paper-explanations.ts carries the same list as SAT_TOP_PROVENANCE
  -- and tests/paper-explanations.test.ts asserts the two sets are equal, so
  -- neither can quietly grow a value the other has never heard of.
  provenance text not null check (provenance in ('sat_top_ai_draft', 'sat_top_editor')),

  -- Why the keyed answer is the answer, in SAT TOP's own words. Empty string
  -- when the row exists only to carry a cross-reference note.
  summary_html text not null default '',

  -- One entry per lettered option: {"label", "isCorrect", "reasonHtml"}.
  -- This is the column the owner's complaint is about - "it doesn't include
  -- why one choice is correct or incorrect". Either every option on screen
  -- gets a reason or none does; a partial set is the defect, not a fix. That
  -- rule is enforced in validateSatTopExplanation rather than here, because a
  -- check constraint cannot see how many options the question has.
  choices jsonb not null default '[]'::jsonb check (jsonb_typeof(choices) = 'array'),

  -- "Select A - explained in detail under question 29", printed on a screen
  -- showing questions 1 to 10. Not a typo: the printed Reading Test numbers
  -- all 52 of its questions in one run across five passages, and this screen
  -- numbers each passage from 1. This column holds the sentence that says so
  -- and names the number the student can actually see. Fourteen rows in the
  -- live bank need it; all fourteen resolve by arithmetic that is checked
  -- against the positions that really exist in the section.
  cross_reference_html text,

  -- WHAT PRODUCED THE ROW, so a future reader never has to guess.
  -- The model id for a draft, null for anything written by the codebase - and
  -- the check below makes those two the same statement rather than two
  -- statements that can drift apart.
  model text,
  -- The script, and its version, that wrote it: e.g.
  -- "scripts/generate-paper-explanations.ts@1". A row nobody can trace is a
  -- row nobody can re-run.
  generator text not null,

  -- A digest of the source paper's explanation this was written to sit under.
  -- If that text is ever re-transcribed, every SAT TOP row written against the
  -- old wording is findable in one query instead of being silently stale.
  source_explanation_sha text not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- A DRAFT NAMES ITS MODEL; A HAND-WRITTEN ROW DOES NOT PRETEND TO HAVE ONE.
  constraint past_paper_explanations_model_matches_provenance
    check ((provenance = 'sat_top_ai_draft') = (model is not null)),

  -- SAT TOP NEVER CITES A LINE NUMBER. This is the load-bearing constraint.
  --
  -- The owner: "you gotta make sure to include 100 percent correct lines for
  -- the passages as well ... as students will be using that to actually find
  -- answer to some question". The honest response is not to try harder - it is
  -- to not cite one at all, and to make that impossible rather than intended.
  --
  -- Why no citation can be trusted: a passage carries <span class="line-num">N
  -- </span> only every fifth printed line, hand-transcribed from a scan. When
  -- 129 of those markers were re-read by two independent readers
  -- (scripts/fix-line-markers-2017.ts), EIGHTEEN were beside the wrong line.
  -- They have been moved since, but the app still has no idea where line 7
  -- begins, because the source never printed it. A generated "line 7" would be
  -- a guess wearing a citation's clothes, and a wrong line number is worse than
  -- none: the student trusts it, hunts, and cannot find the answer.
  --
  -- What replaces it: SAT TOP quotes the passage's own words, and the
  -- generator refuses any quotation that is not a literal substring of the
  -- passage, the question or an option. A quotation is checkable before it is
  -- stored and findable afterwards; a line number is neither.
  --
  -- The prompt forbids it and validateSatTopExplanation refuses it. This is the
  -- third enforcement, and the only one still standing when somebody writes a
  -- row by hand. \m is a word start in Postgres regular expressions, so "a
  -- straight line", "line of reasoning" and "underline" all pass; "line 7",
  -- "Lines 59-62" and "LINE  44" do not.
  constraint past_paper_explanations_never_cites_a_line check (
    (summary_html || ' ' || coalesce(cross_reference_html, '') || ' ' || choices::text)
      !~* '\mlines?[[:space:]]+[0-9]'
  ),

  -- A SAT TOP explanation that is as thin as the one it was written to make up
  -- for has no reason to exist. 160 characters is roughly 28 words, just above
  -- the 26-word median of the Writing explanations this layer is for.
  constraint past_paper_explanations_is_worth_reading
    check (summary_html = '' or char_length(summary_html) >= 160),

  -- Nothing here may run away with the table.
  constraint past_paper_explanations_bounded check (
    char_length(summary_html) <= 6000
    and char_length(coalesce(cross_reference_html, '')) <= 1000
    and char_length(choices::text) <= 20000
  )
);

-- "Which papers still have no SAT TOP layer, and what wrote the ones that do?"
-- is the question the owner will ask, and it is the only non-key read this
-- table has.
create index if not exists past_paper_explanations_provenance_idx
  on public.past_paper_explanations (provenance, created_at desc);

-- Same posture as every other table in this schema: RLS on, no policy, and no
-- grant. anon and authenticated were revoked schema-wide including for future
-- tables (20260906193000), so this table is deny-by-default the moment it
-- exists. All access is server-side through the service-role client.
alter table public.past_paper_explanations enable row level security;
