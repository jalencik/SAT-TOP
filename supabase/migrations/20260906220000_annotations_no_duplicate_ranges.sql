-- One highlight per exact span, per student.
--
-- THE RACE. The overlap merge that decides which existing marks a new
-- highlight replaces is computed in the BROWSER, from the last list the client
-- loaded (AnnotatableHtml -> PastPaperRunner). It therefore cannot see a write
-- that has not come back yet. Two quick taps on the same selection - or a tap
-- on a slow connection, then an impatient second tap - both pass the merge,
-- and the save path is a plain .insert(), so both land.
--
-- The result is two rows describing the same span, which the renderer draws as
-- NESTED <mark> elements whose winning colour depends on the order Postgres
-- happens to return them in. Migration 20260807130000 states that outcome must
-- not happen; nothing was actually preventing it at any layer - not the
-- client, not the server action, and not the schema. Verified before adding
-- this: 17 / 1 / 7 rows across the three tables and zero existing duplicates,
-- so the index applies cleanly.
--
-- The save path upserts on this index, so a repeat becomes a RECOLOUR of the
-- existing mark rather than a second row or an error thrown at a student who
-- only tapped twice.
--
-- WHAT THIS DOES NOT COVER, stated so nobody reads more into it: identical
-- spans only. Two OVERLAPPING but differently-bounded selections still race,
-- and closing that properly means moving the merge itself server-side into the
-- same statement as the insert. This is the cheap systemic half.

create unique index if not exists question_annotations_one_per_range_idx
  on public.question_annotations (user_id, question_id, target, start_offset, end_offset);

create unique index if not exists past_paper_annotations_one_per_range_idx
  on public.past_paper_annotations (user_id, question_id, target, start_offset, end_offset);

create unique index if not exists mock_annotations_one_per_range_idx
  on public.mock_annotations (user_id, session_id, question_id, target, start_offset, end_offset);
