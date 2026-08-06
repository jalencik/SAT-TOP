// The SAT TOP mark, traced from the founder's own glyph in
// LANDING-PAGE-SPEC.pdf: a twin-peaked outline, taller peak on the left, a
// notch between them, flat base. Drawn rather than shipped as a bitmap so it
// stays sharp at every size, inherits currentColor, and costs no request on
// a slow connection.
//
// It lives in its own module because both the nav (a client component) and
// the hero (a server component) render it - importing it out of either one
// would pull that component into the wrong bundle.

type MarkProps = {
  className?: string;
  /** Decorative next to a visible wordmark; labelled when it stands alone. */
  title?: string;
};

export function MountainMark({ className, title }: MarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      role={title ? "img" : "presentation"}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path d="M4 19 9.4 6l3.1 6.1L16 8.4 20 19Z" />
    </svg>
  );
}
