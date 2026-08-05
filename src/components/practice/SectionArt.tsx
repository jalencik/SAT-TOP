// Decorative backdrops so a section card reads as Math or English before the
// label is read. Hand-drawn inline SVG rather than image assets: nothing to
// download, scales cleanly, and colours follow the section language in
// QuestionChips (Math blue, English yellow).
export function MathArt({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 160"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* plotted curve on a light grid */}
      <path d="M20 140h200M20 20v120" opacity="0.35" />
      <path d="M20 110h200M20 80h200M20 50h200" opacity="0.12" />
      <path d="M60 140V20M100 140V20M140 140V20M180 140V20" opacity="0.12" />
      <path d="M24 132C60 132 74 44 120 44s60 60 96 60" opacity="0.9" />
      <circle cx="120" cy="44" r="3.5" fill="currentColor" opacity="0.9" />
      {/* a few symbols, kept sparse */}
      <text x="150" y="42" fontSize="26" stroke="none" fill="currentColor" opacity="0.5">
        π
      </text>
      <text x="34" y="44" fontSize="24" stroke="none" fill="currentColor" opacity="0.4">
        √
      </text>
      <text x="188" y="132" fontSize="22" stroke="none" fill="currentColor" opacity="0.35">
        ∑
      </text>
    </svg>
  );
}

export function ReadingArt({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 160"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* open book */}
      <path d="M28 46c26-10 52-10 78 0v88c-26-10-52-10-78 0V46Z" opacity="0.55" />
      <path d="M212 46c-26-10-52-10-78 0v88c26-10 52-10 78 0V46Z" opacity="0.55" />
      <path d="M106 46v88M134 46v88" opacity="0.35" />
      {/* lines of text */}
      <path d="M44 66h46M44 80h46M44 94h34" opacity="0.28" />
      <path d="M150 66h46M150 80h46M150 94h34" opacity="0.28" />
      <text x="182" y="40" fontSize="30" stroke="none" fill="currentColor" opacity="0.4">
        &ldquo;
      </text>
    </svg>
  );
}
