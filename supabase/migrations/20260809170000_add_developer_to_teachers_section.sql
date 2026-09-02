-- Adds the site's developer (Jaloliddin Musaev) to the landing page's
-- Teachers section, at his own explicit request: "add me as well, you are
-- going to add me as a developer and my SAT 1530, 790 in math, 740 in
-- english, and full stack developer, software engineer at Uztelecom."
--
-- photoUrl is deliberately "" (empty) - Teachers.tsx already handles that
-- gracefully (skips rendering the <Image>, shows the info panel alone) - see
-- its own `{teacher.photoUrl !== "" && ...}` guard. No portrait file exists
-- yet for this entry; the photo the owner shared arrived as inline chat
-- content, which this session has no tool to extract into a real file. Once
-- a real photo file lands at public/teachers/jaloliddin-musaev-portrait.webp
-- (same convention as the other three teachers), update this row's photoUrl
-- to match - either through the admin content editor or a follow-up
-- migration, never by editing this file (it has already run).
--
-- Guarded so re-running this file is a no-op if the entry already exists,
-- same pattern as 20260808130000's guard on the role-split migration.
do $$
begin
  if not exists (
    select 1
    from public.site_content
    where section = 'teachers'
      and data -> 'items' @> '[{"id": "jaloliddin-musaev"}]'::jsonb
  ) then
    update public.site_content
    set data = jsonb_set(
      data,
      '{items}',
      (data -> 'items') || jsonb_build_array(
        jsonb_build_object(
          'id', 'jaloliddin-musaev',
          'name', 'Jaloliddin Musaev',
          'role', 'Developer',
          'scoreLabel', 'SAT 1530',
          'blurb', '790 in Math, 740 in Reading and Writing. Full-stack developer of SAT TOP, and a software engineer at Uztelecom.',
          'highlight', '',
          'photoUrl', ''
        )
      )
    ),
    updated_at = now()
    where section = 'teachers';
  end if;
end $$;
