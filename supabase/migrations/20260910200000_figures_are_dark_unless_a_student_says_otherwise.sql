-- FIGURES ARE DARK UNLESS A STUDENT SAYS OTHERWISE.
--
-- The owner, looking at a Geometry question on his phone on 2026-09-10: "by
-- default, those kind of things or small images background black, you know
-- which can be changed through settings section, it should stay inherently
-- black". The screenshot is a black-on-white graph in a white rectangle,
-- sitting on the #0A0C10 canvas, and he is right that it looks pasted on.
--
-- The stylesheet already does this. globals.css arms --figure-ink for a root
-- that has NOT been told to draw figures light, so a page carrying no
-- data-figure-theme attribute at all draws figures light-on-dark. What did not
-- move with it is the STORED preference, and that is what this migration is
-- for.
--
-- HOW THE DEFAULT WAS DYING, WHICH IS WORTH WRITING DOWN BECAUSE NOTHING ON
-- SCREEN SAID IT WAS HAPPENING. profiles.figure_theme was
-- `not null default 'light'` (20260903090000), from when dark figures were the
-- opt-IN. lib/profile.ts narrowed anything that was not 'dark' to 'light', and
-- FigureThemeToggle writes the value it is handed onto <html> and into
-- localStorage the moment it mounts. So the FIRST time a student opened the
-- Settings screen, the old stored default was written out as an explicit
-- "light" - onto the page, and into the browser copy the root layout's
-- pre-paint script reads on every load afterwards - and dark figures were off
-- for that student for ever, on every screen, silently. The one screen that
-- exists to let a student change this setting was turning it off for them.
--
-- 'DARK' IS SAFE TO DEFAULT TO, AND THAT WAS MEASURED, NOT ASSUMED.
-- 20260903090000 made the toggle opt-in because inverting a figure "silently
-- changes colours on scatterplots and shaded regions where colour carries
-- meaning". That was the right worry. It has since been checked against every
-- image in the bank - tests/question-figure-paint.test.ts carries the counts:
-- 110 figure <img>s, all fully opaque on a near-white baked-in background, 0
-- of them carrying a genuinely coloured region; 266 inline <svg> figures with
-- exactly two non-grey inks between them, both measured at 0 degrees of hue
-- drift through invert(1) hue-rotate(180deg). The class of figure the worry
-- was about does not exist in this bank. If it ever does, that test is where
-- the counts are and this is the default to narrow.

-- ------------------------------------------------------ 1. THE NEW DEFAULT
--
-- New accounts, from here on. Nothing else about the column changes: it stays
-- NOT NULL, and profiles_figure_theme_check still limits it to the two words.
alter table public.profiles
  alter column figure_theme set default 'dark';

-- --------------------------------------------------- 2. THE EXISTING ROWS
--
-- I CANNOT TELL "CHOSE LIGHT" FROM "NEVER CHOSE", AND NOBODY CAN. Read this
-- before deciding the backfill below was careless.
--
-- The column is `not null default 'light'`, so a student who never touched the
-- setting and a student who deliberately asked for the white card are the same
-- byte on disk. There is no audit row, no set_at column, and profiles.updated_at
-- carries no signal either: lib/profile.ts rewrites it on a schedule, every six
-- hours, for every student who loads any /app page. Nothing stored anywhere
-- separates the two populations.
--
-- SO THIS PICKS THE SAFER READING, AND HERE IS WHY IT IS THE SAFER ONE.
--
--   * Almost every 'light' in this column was written by Postgres, not by a
--     student. The toggle shipped on 2026-09-03 and light was the shipped
--     default for the whole week since, so 'light' is what a row holds when
--     nobody has been near it. The only students this could misread are ones
--     who turned dark figures ON and then deliberately back OFF inside that
--     one week.
--   * The two mistakes cost very different things. Flipping a student who
--     really did prefer paper gives them inverted figures they can undo in one
--     tap, on the Settings screen they have already proved they can find -
--     and the switch, the preview and the help text are all right there
--     saying so. NOT flipping them leaves the owner's stated default dead for
--     every existing student, permanently, with nothing on any screen
--     explaining why the thing he asked for did not happen.
--   * A backfill that changed nothing would make part 1 of this migration a
--     lie for everyone who already has a row. New students would get dark
--     figures and existing ones would not, and the difference would be
--     invisible from inside the app.
--
-- SCOPED TO 'light' ON PURPOSE. A row already holding 'dark' is left exactly
-- as it is - that value can only have come from a student tapping the switch.
-- Only figure_theme is written, and public.profiles carries no triggers, so no
-- row's updated_at moves and no student's Clerk mirror is disturbed.
--
-- RUN THIS ONCE. Everything above is an argument about rows written BEFORE
-- 2026-09-10, when 'light' was what the database wrote by itself. Once the
-- default is 'dark', a stored 'light' can only have come from a student
-- tapping the switch, and running this statement again would take that choice
-- away from them with no argument at all. If a database ever needs this
-- migration re-applied, apply part 1 and leave part 2 alone.
update public.profiles
   set figure_theme = 'dark'
 where figure_theme = 'light';

comment on column public.profiles.figure_theme is
  'Student preference for question figures. ''dark'' is the DEFAULT and draws them light-on-dark like the rest of the app; ''light'' is the opt-out and puts each figure back on its white card. Reversed on 2026-09-10 at the owner''s request - it was opt-in dark before that, and every existing ''light'' row was backfilled to ''dark'' because a stored ''light'' from that period is indistinguishable from a row nobody ever touched. From here on a stored ''light'' means a student chose it: lib/profile.ts setFigureTheme is the only writer, and the column default is no longer ''light''.';

-- ON MIGRATION HISTORY. Never diff these filenames against
-- supabase_migrations.schema_migrations: the applied version ids are timestamps
-- Supabase generated at apply time and do not match the numbers in these
-- filenames. Check the OBJECT instead. After this is applied, both of these
-- must come back the way the comments say:
--
--   select column_default from information_schema.columns
--    where table_schema = 'public' and table_name = 'profiles'
--      and column_name = 'figure_theme';
--   -- expected: 'dark'::text
--
--   select figure_theme, count(*) from public.profiles group by 1;
--   -- expected: no 'light' rows at all, until a student chooses one
