-- One active card per word, per student.
--
-- WHAT WAS HAPPENING. All three add paths (addWord, addWordFromBank,
-- quickAddWord) funnel through insertWord, which did a read-then-write:
-- findActiveWordId() asked "does this student already have this word?", and if
-- the answer was no, inserted it. Two taps on Add that land inside the same
-- round trip both read "no" and both insert. Nothing behind them said no, so
-- the database took both.
--
-- That is not a hypothetical. On the live database when this was written:
--
--   "lucid"     x3 for one student, created 17:02:36.797, :37.934, :39.534
--   "ephemeral" x6 for another,     created 19:13:16.856 through :21.336
--
-- Three copies in 2.7 seconds and six in 4.5 - a student pressing a button
-- that did not look like it had done anything yet. 7 of the 23 active rows in
-- the whole table were duplicates.
--
-- TWO THINGS BREAK, and a student could explain neither.
--
-- 1. The practice history splits in two. Every copy gets its own
--    vocabulary_progress row from the vocabulary_words_after_insert trigger,
--    so "lucid" is three separate cards in Flashcards. That student rated one
--    copy "hard" and another "medium"; the third has never been rated. The
--    word keeps coming back and the ratings never seem to stick.
--
-- 2. The word becomes permanently unaddable. findActiveWordId() ended in
--    .maybeSingle(), which PostgREST answers with an error (PGRST116) the
--    moment the filter matches more than one row. From the second duplicate
--    onward every add of that word, every Bank search that checks "already
--    saved", and every mid-practice collect of it throws. The student hits a
--    failure they cannot get past, on that word, forever.
--
-- WHY THIS IS A CONSTRAINT AND NOT A DISABLED BUTTON. The two taps are two
-- separate HTTP requests. The whole point of the race is that neither has
-- committed when the other reads, so no amount of client-side guarding can
-- see it. Only the database is in a position to refuse.

-- ---------------------------------------------------------------- clean up
--
-- The index below cannot be created while duplicates exist, so they are
-- resolved first. Nothing is deleted: the losing rows are ARCHIVED, which is
-- the same non-destructive state archiveWord() has always used. Their
-- vocabulary_progress rows survive with them, so if any of this turns out to
-- be the wrong choice it is recoverable with an UPDATE rather than gone.

-- Deliberately ONE statement rather than a temp table plus two updates. This
-- runs through a connection pooler, where consecutive statements are not
-- promised the same backend and a temporary table can therefore disappear
-- between them. A single statement cannot be split: every CTE below sees one
-- snapshot, and either all of it lands or none of it does.
with ranked as (
select
  w.id,
  w.user_id,
  lower(w.word) as word_key,
  w.definition,
  w.example,
  w.image_url,
  row_number() over (
    partition by w.user_id, lower(w.word)
    order by
      -- Keep the copy the student has actually practised. Rating is the only
      -- signal that a human has looked at this card.
      (p.rating is not null) desc,
      -- Among practised copies, the one furthest along the review schedule is
      -- the most recent truth about how well they know the word.
      case when p.rating is not null then p.next_review_at end desc nulls last,
      -- Then a copy that carries a definition over one collected blank
      -- mid-practice.
      (btrim(coalesce(w.definition, '')) <> '') desc,
      -- Then the original, so an untouched set of identical copies collapses
      -- onto the first one the student made rather than an arbitrary later.
      w.created_at asc,
      w.id asc
  ) as rn
from public.vocabulary_words w
left join public.vocabulary_progress p on p.word_id = w.id
where w.status = 'active'
  and exists (
    select 1
    from public.vocabulary_words other
    where other.user_id = w.user_id
      and lower(other.word) = lower(w.word)
      and other.status = 'active'
      and other.id <> w.id
  )
),

-- Nothing the student typed is lost. If the surviving card is missing a
-- definition, an example or an image that one of the discarded copies had,
-- this is where it comes from. (In the two live cases the copies are
-- identical, so it changes nothing there - it is here because the next
-- duplicate may not be.)
salvage as (
  select
    user_id,
    word_key,
    max(nullif(btrim(definition), '')) as definition,
    max(nullif(btrim(example), ''))    as example,
    max(image_url)                     as image_url
  from ranked
  where rn > 1
  group by user_id, word_key
),

merged as (
  update public.vocabulary_words keeper
     set definition = coalesce(nullif(btrim(keeper.definition), ''), salvage.definition, keeper.definition),
         example    = coalesce(nullif(btrim(keeper.example), ''), salvage.example, keeper.example),
         image_url  = coalesce(keeper.image_url, salvage.image_url)
    from salvage
   where keeper.id in (select id from ranked where rn = 1)
     and salvage.user_id = keeper.user_id
     and salvage.word_key = lower(keeper.word)
  returning keeper.id
)

-- The keepers (rn = 1) and the losers (rn > 1) are disjoint sets of rows, so
-- no row is written twice by the two updates in this statement.
update public.vocabulary_words
   set status = 'archived'
 where id in (select id from ranked where rn > 1);

-- ------------------------------------------------------------- the invariant
--
-- Partial, because archiving is how a student removes a word: they must be
-- able to archive "lucid" and later add it again. Only ACTIVE cards are the
-- ones that must be unique.
--
-- lower(word) rather than word, because the app has always treated
-- "Ubiquitous" and "ubiquitous" as the same word (findActiveWordId used
-- ilike). The index now says the same thing the code always meant.
create unique index if not exists vocabulary_words_one_active_per_student
  on public.vocabulary_words (user_id, lower(word))
  where status = 'active';
