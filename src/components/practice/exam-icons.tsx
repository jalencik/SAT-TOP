// Icons used only by the Bluebook-style exam chrome. Deliberately a separate
// file from src/components/app/icons.tsx: that one is shared by the sidebar,
// the dashboard and every other agent's surface, and a merge conflict there
// costs more than a few duplicated <svg> tags here.
//
// Same hand-written outline style as icons.tsx - no icon library, per
// CLAUDE.md "No new npm packages without asking me first".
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

// Focus mode. A magnifier, not a fullscreen arrow-corners glyph - the owner
// asked for the magnifier specifically (spec item 14a).
export function MagnifierIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

export function CalculatorIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M7.5 7h9" />
      <path d="M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" />
    </svg>
  );
}

// Reference sheet: a sheet of paper with a drawn figure on it.
export function ReferenceIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="m8.5 16 3.5-6 3.5 6H8.5Z" />
      <path d="M9 7h6" />
    </svg>
  );
}

export function ChevronDownIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function ChevronUpIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="m6 15 6-6 6 6" />
    </svg>
  );
}

export function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function PauseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M9.5 5v14M14.5 5v14" />
    </svg>
  );
}

export function PlayIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M8 5.5v13l10-6.5-10-6.5Z" />
    </svg>
  );
}

// Dock / undock. An arrow pushing a panel against the left edge.
export function DockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M4 4v16" />
      <rect x="7.5" y="7" width="12" height="10" rx="1" />
    </svg>
  );
}

export function UndockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="6" width="12" height="10" rx="1" />
      <path d="M9 10h12M17 6l4 4-4 4" />
    </svg>
  );
}

// Expand / restore the panel's size.
export function ExpandIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M14 4h6v6M20 4l-7 7" />
      <path d="M10 20H4v-6M4 20l7-7" />
    </svg>
  );
}

export function ShrinkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M20 4l-6 6M14 4v6h6" />
      <path d="M4 20l6-6M10 20v-6H4" />
    </svg>
  );
}

// The grab affordance on a panel header. Purely decorative - the whole header
// is the drag surface, this just says so.
export function GripIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="2.5" />
    </svg>
  );
}
