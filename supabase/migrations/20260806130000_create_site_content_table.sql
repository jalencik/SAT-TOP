-- Landing-page content the founder must be able to change without a
-- developer: teacher profiles, student results, and course pricing.
--
-- WHY ONE TABLE OF JSON RATHER THAN THREE TABLES
-- CLAUDE.md asks every decision to optimise for "one place to look when it
-- breaks". Three dedicated tables would mean three RLS policies, three
-- ordering columns, three sets of server actions and three admin screens,
-- for content the public page always reads in one go. One keyed table is a
-- single round trip, a single admin area, and adding a field later (a
-- teacher's Telegram handle, a second price tier) needs no migration at all.
--
-- The trade-off is that Postgres cannot validate the shape of `data`. That
-- is handled in src/lib/site-content.ts, which parses every section against
-- an explicit schema and falls back to the compiled-in defaults per section
-- - so a malformed row degrades to the page seeded here instead of blanking
-- the landing page or throwing.
--
-- See CLAUDE.md non-negotiable #2: never edit this file once it has run.
-- Add a new migration instead.

create table if not exists public.site_content (
  section     text primary key,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  -- text, not uuid: this holds a Clerk user id ("user_2abc..."), the same
  -- shape as profiles.id. No foreign key, so an admin whose profile row is
  -- later removed cannot block a content save.
  updated_by  text
);

alter table public.site_content enable row level security;

-- Landing-page copy is public, non-user data (CLAUDE.md rule #3 governs
-- reads of *user* data) - safe to read without auth. There is deliberately
-- no insert/update/delete policy for anon or authenticated: every write
-- goes through a server action that re-checks the admin role and uses the
-- service-role key.
create policy "site content is publicly readable"
  on public.site_content for select
  to anon, authenticated
  using (true);

-- Seeded from the founder's own specification so switching the page over to
-- the database does not change a single pixel. Every fact below traces to
-- LANDING-PAGE-SPEC.pdf: teachers to the cork-board cards on pages 6-7,
-- courses to the course pages 10-12, aggregate results to the 15 verified
-- testimonials recorded in src/lib/landing-data.ts.

insert into public.site_content (section, data) values (
  'teachers',
  $json$
  {
    "eyebrow": "The people behind the results",
    "heading": "Meet our teachers.",
    "items": [
      {
        "id": "ulugbek-nishonov",
        "name": "Ulug'bek Nishonov",
        "role": "SAT expert",
        "scoreLabel": "SAT 1560",
        "photoUrl": "/teachers/ulugbek-nishonov-portrait.webp",
        "blurb": "SAT 1560 with a perfect 800 in Math, and an International Math Olympiadist. A year and a half of teaching, and more than 1,000 students so far.",
        "highlight": "Students reaching 770+ in Math and 1400+ overall."
      },
      {
        "id": "omadbek-abdumannobov",
        "name": "Omadbek Abdumannobov",
        "role": "Math teacher",
        "scoreLabel": "SAT 1470",
        "photoUrl": "/teachers/omadbek-abdumannobov-portrait.webp",
        "blurb": "SAT 1470 with a perfect 800 in Math, and IELTS 7.5. A year and a half teaching SAT Math to more than 600 students.",
        "highlight": "Students scoring up to 800 in Math."
      },
      {
        "id": "jahongir-boltayev",
        "name": "Jahongir Boltayev",
        "role": "English teacher",
        "scoreLabel": "SAT EBRW 710+",
        "photoUrl": "/teachers/jahongir-boltayev-portrait.webp",
        "blurb": "710+ on SAT EBRW and IELTS 7. A year and a half teaching SAT English to more than 600 students.",
        "highlight": "Students scoring up to 760 in EBRW."
      }
    ]
  }
  $json$::jsonb
) on conflict (section) do nothing;

-- `students` is deliberately empty. The 15 documented outcomes are verified
-- in aggregate only - no per-student name, section split or story exists in
-- writing yet, and inventing one would be the single most damaging thing
-- this page could do. The admin screen adds them; until then the section
-- shows the aggregate, which is sourced.
insert into public.site_content (section, data) values (
  'results',
  $json$
  {
    "eyebrow": "Results",
    "heading": "The scores our students actually got.",
    "stats": {
      "studentCount": 15,
      "averageScore": 1399,
      "averageImprovement": 111,
      "minImprovement": 70,
      "maxImprovement": 150,
      "benchmarkScore": 1029,
      "benchmarkLabel": "Average test taker",
      "benchmarkSource": "College Board, mean total score for the Class of 2025"
    },
    "students": []
  }
  $json$::jsonb
) on conflict (section) do nothing;

-- `status` is either 'live' or 'soon'. Three of the six features the spec
-- advertises are not built yet: there is no student-facing mock exam UI, no
-- Desmos calculator and no study planner anywhere in src/. Rather than claim
-- them outright or drop them, each carries a flag the founder flips from the
-- admin screen the day it ships. Anything that is not exactly 'soon' renders
-- as live, so a typo fails towards the honest-looking state, not away from it.
insert into public.site_content (section, data) values (
  'features',
  $json$
  {
    "eyebrow": "Features",
    "heading": "Everything the exam asks of you, in one place.",
    "items": [
      {
        "id": "mocks",
        "title": "Real exam-style mocks",
        "body": "Practise in the same environment as the real exam, in a pixel-faithful test interface.",
        "status": "soon"
      },
      {
        "id": "study-plan",
        "title": "A study plan that adapts",
        "body": "Tell us your test date and your target, and get a day-by-day plan that changes as you improve.",
        "status": "soon"
      },
      {
        "id": "courses",
        "title": "Courses and feedback",
        "body": "Study the courses that match your weak points, and find out what to fix before the next mock.",
        "status": "live"
      },
      {
        "id": "calculator",
        "title": "Built-in Desmos calculator",
        "body": "The exact graphing calculator from test day, embedded in every math question.",
        "status": "soon"
      },
      {
        "id": "vocabulary",
        "title": "Vocabulary, as a game",
        "body": "Lock in the words you keep tripping over through short interactive rounds, not flashcard drudgery.",
        "status": "live"
      },
      {
        "id": "live-lessons",
        "title": "Individual live lessons",
        "body": "Book one-to-one lessons and personal mentorship with mentors who scored 1500+ themselves.",
        "status": "live"
      }
    ]
  }
  $json$::jsonb
) on conflict (section) do nothing;

insert into public.site_content (section, data) values (
  'courses',
  $json$
  {
    "eyebrow": "Courses",
    "heading": "Built around your exam date.",
    "items": [
      {
        "id": "pre-sat-math",
        "title": "Pre-SAT Math",
        "subtitle": "Build a Strong Foundation for SAT Success",
        "summary": "The perfect starting point for students who want to master SAT Math from the ground up.",
        "badge": "",
        "highlights": [
          "Learn SAT Math from the basics",
          "Cover all essential SAT Math topics",
          "Understand concepts logically instead of memorizing formulas",
          "Improve speed and accuracy in problem-solving",
          "Build a foundation for a future 750+ Math score",
          "3 classes per week",
          "2-hour live lessons",
          "1-month program",
          "Small-group learning environment"
        ],
        "bestForLabel": "Best for students who",
        "bestFor": [
          "Are new to SAT preparation",
          "Need stronger Math fundamentals",
          "Want to improve their SAT Math score"
        ],
        "goal": "",
        "prices": [
          { "amount": 300000, "note": "1 month" }
        ]
      },
      {
        "id": "sat-august-intensive",
        "title": "SAT August Intensive",
        "subtitle": "60-Day SAT Preparation Program",
        "summary": "Designed for students aiming for the August SAT exam.",
        "badge": "",
        "highlights": [
          "3 Math classes per week",
          "3 English classes per week",
          "1 weekly review session",
          "Daily live lessons (2-3 hours)",
          "Small groups of up to 25 students",
          "Continuous monitoring and progress tracking",
          "Regular mock tests and detailed analysis",
          "All lessons are recorded for later access"
        ],
        "bestForLabel": "Requirements",
        "bestFor": [
          "Math: Grade 8-9 foundation",
          "English: B1-B2 level recommended",
          "Taught by SAT Math instructors (800/800) and SAT English instructors (710-760/800)"
        ],
        "goal": "Opportunity to achieve a 1350+ SAT score with intensive preparation.",
        "prices": [
          { "amount": 550000, "note": "1 subject / 2 months" },
          { "amount": 990000, "note": "Math + English / 2 months" }
        ]
      },
      {
        "id": "sat-september-intensive",
        "title": "SAT September Intensive",
        "subtitle": "90-Day SAT Preparation Program",
        "summary": "Perfect for students targeting the September SAT exam.",
        "badge": "",
        "highlights": [
          "3 Math classes per week",
          "3 English classes per week",
          "1 weekly review session",
          "Daily live lessons (2-3 hours)",
          "Small groups of up to 25 students",
          "Continuous monitoring and feedback",
          "Weekly mock exams and score analysis",
          "All lessons are recorded for later access"
        ],
        "bestForLabel": "Requirements",
        "bestFor": [
          "Math: Grade 8-9 foundation",
          "English: B1-B2 level recommended",
          "Taught by SAT Math instructors (800/800) and SAT English instructors (710-760/800)"
        ],
        "goal": "Opportunity to achieve a 1350+ SAT score in 3 months.",
        "prices": [
          { "amount": 850000, "note": "1 subject / 3 months" },
          { "amount": 1400000, "note": "Math + English / 3 months" }
        ]
      }
    ]
  }
  $json$::jsonb
) on conflict (section) do nothing;
