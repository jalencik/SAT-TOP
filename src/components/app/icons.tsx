// Small hand-written outline icons - avoids adding an icon library dependency
// (CLAUDE.md: "No new npm packages without asking me first").
import type { SVGProps } from "react";

const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

// `title` names the glyph when it stands alone. SVGProps has no title of its
// own (that lives on HTMLAttributes), which is why it is declared here.
type IconProps = SVGProps<SVGSVGElement> & { title?: string };

// Every icon below renders through this, and it decides one thing: whether
// the svg is part of the accessible tree. An outline glyph sitting next to
// its own label ("Home", "Mocks", "Mark for review") is decoration, and an
// unlabelled inline svg is not silent - VoiceOver and TalkBack read it as
// "image" or "group", so a screen reader user tabbing the sidebar heard
// "image, Home, image, Question Bank..." down the whole list. Of the ~49 call
// sites only a handful passed aria-hidden themselves. So the default is
// hidden, and an icon becomes an image only when the caller names it - with
// `title` (rendered as the svg's own <title>, the way SVG expects), or with
// aria-label / aria-labelledby. Same contract as MountainMark on the landing
// page: role="img" when named, role="presentation" plus aria-hidden when not.
// A caller's own props spread last, so an explicit aria-hidden="true" at a
// call site still wins.
// Nothing in the app loses its name to this: every button whose only content
// is one of these icons already carries an aria-label (checked at the time of
// writing: Sidebar's Settings/collapse, ThemeToggle, ExamTopBar's back and
// mark, ExamActionBar's previous and vocab, PastPaperRunner's report).
function Icon({ title, children, ...props }: IconProps) {
  const labelled = Boolean(title || props["aria-label"] || props["aria-labelledby"]);
  return (
    <svg
      {...base}
      role={labelled ? "img" : "presentation"}
      aria-hidden={labelled ? undefined : true}
      {...props}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

export function HomeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 11.5 12 4l9 7.5" />
      <path d="M5.5 10v9a1 1 0 0 0 1 1H9a1 1 0 0 0 1-1v-4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v4a1 1 0 0 0 1 1h2.5a1 1 0 0 0 1-1v-9" />
    </Icon>
  );
}

// The language switch: a globe, the sign most apps use for "change language".
export function GlobeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
    </Icon>
  );
}

export function FlameIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3c.6 3.2 2.4 4.3 3.9 6a7 7 0 1 1-11.2 5.6c0-2.6 1.3-4.3 2.8-5.8.4 1 1 1.7 1.9 2.1C9.2 8 10 5.4 12 3Z" />
    </Icon>
  );
}

export function SettingsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="3.25" />
      <path d="M19.4 15a1.6 1.6 0 0 0 .32 1.77l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.6 1.6 0 0 0-1.77-.32 1.6 1.6 0 0 0-1 1.47V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.77.32l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.6 1.6 0 0 0 4.6 15a1.6 1.6 0 0 0-1.47-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.32-1.77l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.6 1.6 0 0 0 9 4.6a1.6 1.6 0 0 0 1-1.47V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.47 1.6 1.6 0 0 0 1.77-.32l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.6 1.6 0 0 0 19.4 9v.09a1.6 1.6 0 0 0 1.47 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z" />
    </Icon>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Icon>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </Icon>
  );
}

export function ListIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </Icon>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19 12H5M11 18l-6-6 6-6" />
    </Icon>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </Icon>
  );
}

export function TargetIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </Icon>
  );
}

export function BookIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H12v16H5.5A1.5 1.5 0 0 1 4 18.5v-13Z" />
      <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H12v16h6.5a1.5 1.5 0 0 0 1.5-1.5v-13Z" />
    </Icon>
  );
}

export function TimerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l3 2" />
      <path d="M9 2h6M12 2v3" />
    </Icon>
  );
}

export function PastPapersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M9 12h6M9 16h6" />
    </Icon>
  );
}

// Two books standing and one leaning on them: the shelf, not the reading.
export function MaterialsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 4.5h3.5v15H4zM9.5 4.5H13v15H9.5z" />
      <path d="m15.2 6.1 3-.8 3.4 13.4-3 .8z" />
    </Icon>
  );
}

export function CoursesIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4 2 8l10 4 10-4-10-4Z" />
      <path d="M6 10.5V16c0 1.1 2.7 2.5 6 2.5s6-1.4 6-2.5v-5.5" />
    </Icon>
  );
}

// Two letters, not one more book: the Question Bank beside it is the book.
export function VocabIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 18.5 7.6 5.5l5.1 13M4.3 14h6.6" />
      <circle cx="17.6" cy="15.2" r="3.3" />
      <path d="M20.9 11.7v6.8" />
    </Icon>
  );
}

export function SavedIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4-7 4V4.5a1 1 0 0 1 1-1Z" />
    </Icon>
  );
}

export function MistakesIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17h.01" />
    </Icon>
  );
}

export function PerformanceIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 21V13M11 21V8M18 21V4" />
      <path d="M2.5 21h19" />
    </Icon>
  );
}

export function BugIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="8" y="8" width="8" height="10" rx="4" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2M4 12h4M16 12h4M5 8l3 2M19 8l-3 2M5 18l3-2M19 18l-3-2M12 18v3" />
    </Icon>
  );
}

export function MessageIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10A1.5 1.5 0 0 1 18.5 17H9l-5 4V5.5Z" />
    </Icon>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" />
    </Icon>
  );
}

export function ProfileIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4.5 20c1.5-4 5-5.5 7.5-5.5s6 1.5 7.5 5.5" />
    </Icon>
  );
}

// Two-person silhouette - distinct from the single-speech-bubble MessageIcon
// (1:1 support threads) and single-person ProfileIcon, since Community is
// the one nav item that means "everyone, in one room."
export function CommunityIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="9" cy="9" r="3.2" />
      <path d="M3.2 19.4c1.1-3.4 3.5-5 5.8-5s4.7 1.6 5.8 5" />
      <path d="M14.8 5.3a3 3 0 0 1 0 5.9" />
      <path d="M16.6 14.6c1.8.6 3 2.1 3.6 4.6" />
    </Icon>
  );
}

export function ChevronsLeftIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M11 17 6 12l5-5M18 17l-5-5 5-5" />
    </Icon>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m9 6 6 6-6 6" />
    </Icon>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="11" width="14" height="9.5" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2" />
    </Icon>
  );
}

export function InstagramIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="16.8" cy="7.2" r="0.6" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function TelegramIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20.5 4 3 11.2l5.3 1.9M20.5 4 17 20l-8.7-6.9M20.5 4 8.3 13.1v5.3l2.8-3" />
    </Icon>
  );
}

export function SpeakerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4ZM15.5 9.2a4 4 0 0 1 0 5.6M18 6.7a7.5 7.5 0 0 1 0 10.6" />
    </Icon>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12.5 9.5 17 19 7" />
    </Icon>
  );
}

// "Close the mock" in the exam's overflow menu. The owner asked for a door
// specifically - his words, "to show the symbol of leaving" - so this is a
// door panel with its handle plus an arrow going out through the opening,
// rather than the plain arrow the app already uses for "back".
export function DoorIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12.5 21H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6.5" />
      <circle cx="10.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
      <path d="M15 12h6M18 9l3 3-3 3" />
    </Icon>
  );
}

// THE SAT TOP MARK, and the same one everywhere.
//
// This used to be a DIFFERENT mountain: `m3 19 6.5-11L13 13l2-3 6 9H3Z` plus a
// small filled circle. Its shape did not match MountainMark - the founder's
// own glyph, traced from LANDING-PAGE-SPEC.pdf - and the split ran straight
// down the middle of the product:
//
//   MountainMark  landing nav, hero, footer, final CTA, error, 404, every
//                 loading screen
//   this one      sign-in, sign-up, the app sidebar on every signed-in page,
//                 the mock exam screen, the practice top bar
//
// So a student saw the real mark before they signed in and a different
// mountain for the whole of the time they were actually using the product,
// including on both exam screens. Two marks is not a brand.
//
// The geometry below is MountainMark's path exactly - tall left peak, inward
// notch, shorter right peak, open centre, flat base. Nothing is reinterpreted;
// the wrong one was simply replaced by the right one. Stroke weight stays at
// the Icon wrapper's 1.75, which is the app-chrome weight these call sites are
// built around, rather than the mark's own 2.
export function MountainIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 19 9.4 6l3.1 6.1L16 8.4 20 19Z" />
    </Icon>
  );
}

// The 30-day climb: a flag on a pole, the flag the climber carries.
export function FlagIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 21V4M6 4h11l-2.5 4L17 12H6" />
    </Icon>
  );
}
