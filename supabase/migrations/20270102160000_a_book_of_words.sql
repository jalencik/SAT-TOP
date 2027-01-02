-- A BOOK OF WORDS: the SAT TOP Vocabook.
--
-- The other books are chapters of questions. The Vocabook is chapters of
-- words: each chapter has 25 words with their Uzbek meanings, a short story
-- that uses every one of them, and ten questions on the story. The questions
-- are the book's own (book_own_questions, as in HardBook), so answering them,
-- Saved and Mistakes work as they do in every other book. The words and the
-- story need somewhere to live, and they belong to the chapter, so the chapter
-- gets two more columns. A chapter of questions leaves both empty.
--
-- words: [{"n": 1, "word": "advocate", "pos": "verb", "uz": "yoqlamoq",
--          "meaning": "...", "example": "...", "synonym": "...", "antonym": "..."}]
-- story: one array per paragraph; each piece is either text, or a word of the
--        chapter as it stands in the story with its number: ["advocate", 1].
--
-- The book itself, its words and its questions are loaded by staff with a SQL
-- file kept outside this repository (the book is what a student joins the
-- course for). That file runs these same two lines first, so the order in
-- which the two are run does not matter.

alter table public.book_chapters
  add column if not exists words jsonb not null default '[]'::jsonb check (jsonb_typeof(words) = 'array'),
  add column if not exists story jsonb not null default '[]'::jsonb check (jsonb_typeof(story) = 'array');

comment on column public.book_chapters.words is
  'A chapter of words: [{n, word, pos, uz, meaning, example, synonym, antonym}]. Empty for a chapter of questions.';
comment on column public.book_chapters.story is
  'The chapter''s story: one array per paragraph of text pieces and [text, word number] pairs. Empty for a chapter of questions.';
