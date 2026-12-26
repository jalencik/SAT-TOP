"use client";

import type { ReactNode, RefObject } from "react";
import { FloatingPanel } from "@/components/practice/FloatingPanel";
import { useT } from "@/lib/i18n/client";

// The reference sheet the Digital SAT gives every student in the Math modules
// (spec items 1-3). Same content and same order as the real one.
//
// Formulas are native MathML, per CLAUDE.md ("Math renders as native MathML.
// No MathJax, no KaTeX"). They are written as MathML source strings and set as
// HTML rather than as JSX elements because @types/react ships no typings for
// <mfrac>/<msup>/<msqrt>, so <mfrac> in TSX fails typecheck. The HTML parser
// puts <math> into the MathML namespace natively, which is the same path every
// question in the bank already renders through. Every string here is written
// by hand in this file - none of it comes from a database or a student.
function Formula({ mathml }: { mathml: string }) {
  return <span className="block text-base text-text" dangerouslySetInnerHTML={{ __html: mathml }} />;
}

// Figures are drawn, not described - the owner asked for labelled diagrams,
// not a list of equations. currentColor throughout so they re-theme with the
// rest of the app instead of being black line art on a dark canvas.
//
// A live student complaint was "formulas are not visible" - the panel and its
// content were both too small to read on a phone. width/height are scaled up
// 1.3x from the original 92x72 while the viewBox keeps the original
// coordinate system: every hand-placed path, circle and label in the Rows
// below scales up uniformly with it (SVG's default preserveAspectRatio does
// the scaling), so this one number enlarges every figure without re-tuning
// any of their individual points.
const figureProps = {
  width: 120,
  height: 94,
  viewBox: "0 0 92 72",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: "shrink-0 text-text-2",
  "aria-hidden": true,
};

const labelProps = { fill: "currentColor", stroke: "none", fontSize: 10 };

function Row({ figure, children }: { figure: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 border-b border-divider py-4 last:border-b-0">
      {figure}
      <div className="flex min-w-0 flex-col gap-1.5 text-base">{children}</div>
    </div>
  );
}

export function ReferenceSheet({
  onClose,
  boundsRef,
}: {
  onClose: () => void;
  boundsRef: RefObject<HTMLElement | null>;
}) {
  const t = useT();
  // One sentence with the formula inside it. The whole line is one key, so the
  // Uzbek can put the formula where Uzbek puts it; {value} marks the spot.
  const [radiansBefore, radiansAfter = ""] = t("The number of radians of arc in a circle is {value}.").split("{value}");
  return (
    <FloatingPanel
      title={t("Reference")}
      onClose={onClose}
      boundsRef={boundsRef}
      // Opens away from the calculator's left dock so the two do not land on
      // top of each other when a student opens both.
      initialPositionClass="top-2 right-2"
      // Was min(340px, ...) - a live student complaint ("formulas are not
      // visible") traced to this panel being too small on both counts: not
      // just small content (fixed above) but a cap that was narrower than the
      // room actually available even on a 375px phone. 460px roughly matches
      // the calculator's own default width (400px) plus headroom for the
      // wider figure+formula rows this panel draws; calc(100% - 1rem) still
      // wins on any surface narrower than that, so a phone gets whatever the
      // exam surface actually has instead of an arbitrary smaller number.
      width="min(460px, calc(100% - 1rem))"
    >
      <div className="px-4" style={{ height: "min(64vh, 620px)", overflowY: "auto" }}>
        <Row
          figure={
            <svg {...figureProps}>
              <circle cx="36" cy="36" r="24" />
              <path d="M36 36h24" />
              <text x="46" y="33" {...labelProps}>
                r
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><mi>A</mi><mo>=</mo><mi>&#960;</mi><msup><mi>r</mi><mn>2</mn></msup></math>" />
          <Formula mathml="<math><mi>C</mi><mo>=</mo><mn>2</mn><mi>&#960;</mi><mi>r</mi></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <rect x="12" y="20" width="56" height="32" />
              <text x="37" y="17" {...labelProps}>
                &#8467;
              </text>
              <text x="72" y="39" {...labelProps}>
                w
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><mi>A</mi><mo>=</mo><mi>&#8467;</mi><mi>w</mi></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <path d="M10 56h60L44 14 10 56Z" />
              <path d="M44 14v42" strokeDasharray="3 3" />
              <path d="M44 50h6v6" />
              <text x="47" y="36" {...labelProps}>
                h
              </text>
              <text x="24" y="67" {...labelProps}>
                b
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><mi>A</mi><mo>=</mo><mfrac><mn>1</mn><mn>2</mn></mfrac><mi>b</mi><mi>h</mi></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <path d="M14 56h52L14 16v40Z" />
              <path d="M14 48h8v8" />
              <text x="4" y="38" {...labelProps}>
                a
              </text>
              <text x="38" y="67" {...labelProps}>
                b
              </text>
              <text x="44" y="32" {...labelProps}>
                c
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><msup><mi>c</mi><mn>2</mn></msup><mo>=</mo><msup><mi>a</mi><mn>2</mn></msup><mo>+</mo><msup><mi>b</mi><mn>2</mn></msup></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <path d="M16 56h50L16 27v29Z" />
              <path d="M16 48h8v8" />
              <path d="M56 56a10 10 0 0 0-4-8" />
              <text x="47" y="54" textAnchor="end" {...labelProps}>
                30&#176;
              </text>
              <text x="20" y="24" {...labelProps}>
                60&#176;
              </text>
              {/* The sides, on the triangle, as the printed sheet has them (F-036). */}
              <text x="11" y="44" textAnchor="end" {...labelProps}>
                x
              </text>
              <text x="41" y="67" textAnchor="middle" {...labelProps}>
                x&#8730;3
              </text>
              <text x="44" y="36" {...labelProps}>
                2x
              </text>
            </svg>
          }
        >
          {/* Two rows on this sheet read "Special right triangle", and the
              angles that tell them apart are drawn INSIDE the figure - which
              is aria-hidden, because it is line art. So to anything that is
              not looking at the picture these two rows were the same row
              twice. The visible text stays as the printed sheet has it; the
              qualifier is hidden. */}
          <p className="text-text-2">{t("Special right triangle")}<span className="sr-only">{t(", 30, 60 and 90 degrees")}</span></p>
          <Formula mathml="<math><mi>x</mi><mo>,</mo><mspace width='4px'/><mi>x</mi><msqrt><mn>3</mn></msqrt><mo>,</mo><mspace width='4px'/><mn>2</mn><mi>x</mi></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <path d="M18 56h44L18 12v44Z" />
              <path d="M18 48h8v8" />
              <path d="M50 56a12 12 0 0 0-3.5-8.5" />
              <path d="M18 22a10 10 0 0 0 7.07-2.93" />
              <text x="44" y="54" textAnchor="end" {...labelProps}>
                45&#176;
              </text>
              <text x="20" y="38" {...labelProps}>
                45&#176;
              </text>
              <text x="13" y="36" textAnchor="end" {...labelProps}>
                s
              </text>
              <text x="40" y="67" textAnchor="middle" {...labelProps}>
                s
              </text>
              <text x="44" y="31" {...labelProps}>
                s&#8730;2
              </text>
            </svg>
          }
        >
          <p className="text-text-2">{t("Special right triangle")}<span className="sr-only">{t(", 45, 45 and 90 degrees")}</span></p>
          <Formula mathml="<math><mi>s</mi><mo>,</mo><mspace width='4px'/><mi>s</mi><mo>,</mo><mspace width='4px'/><mi>s</mi><msqrt><mn>2</mn></msqrt></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <path d="M12 26h44v30H12z" />
              <path d="M12 26l14-12h44v30l-14 12" />
              <path d="M56 26l14-12" />
              <text x="30" y="66" {...labelProps}>
                &#8467;
              </text>
              <text x="60" y="46" {...labelProps}>
                w
              </text>
              <text x="4" y="44" {...labelProps}>
                h
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><mi>V</mi><mo>=</mo><mi>&#8467;</mi><mi>w</mi><mi>h</mi></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <ellipse cx="40" cy="18" rx="20" ry="7" />
              <path d="M20 18v34M60 18v34" />
              <path d="M20 52a20 7 0 0 0 40 0" />
              <path d="M40 18h20" strokeDasharray="3 3" />
              <text x="46" y="9" {...labelProps}>
                r
              </text>
              <text x="64" y="38" {...labelProps}>
                h
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><mi>V</mi><mo>=</mo><mi>&#960;</mi><msup><mi>r</mi><mn>2</mn></msup><mi>h</mi></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <circle cx="40" cy="36" r="24" />
              <ellipse cx="40" cy="36" rx="24" ry="8" strokeDasharray="3 3" />
              <path d="M40 36 58.4 20.6" />
              <text x="45" y="23" {...labelProps}>
                r
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><mi>V</mi><mo>=</mo><mfrac><mn>4</mn><mn>3</mn></mfrac><mi>&#960;</mi><msup><mi>r</mi><mn>3</mn></msup></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <path d="M40 10 18 54M40 10l22 44" />
              <ellipse cx="40" cy="54" rx="22" ry="7" />
              <path d="M40 54h22" strokeDasharray="3 3" />
              <path d="M40 10v44" strokeDasharray="3 3" />
              <text x="64" y="58" {...labelProps}>
                r
              </text>
              <text x="31" y="38" {...labelProps}>
                h
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><mi>V</mi><mo>=</mo><mfrac><mn>1</mn><mn>3</mn></mfrac><mi>&#960;</mi><msup><mi>r</mi><mn>2</mn></msup><mi>h</mi></math>" />
        </Row>

        <Row
          figure={
            <svg {...figureProps}>
              <path d="M46 8 10 46 36 60 82 50Z" />
              <path d="M46 8 36 60" />
              <path d="M10 46 56 36 82 50M46 8 56 36" strokeDasharray="3 3" />
              <path d="M46 8v40" strokeDasharray="3 3" />
              <text x="17" y="62" {...labelProps}>
                &#8467;
              </text>
              <text x="60" y="66" {...labelProps}>
                w
              </text>
              <text x="48" y="46" {...labelProps}>
                h
              </text>
            </svg>
          }
        >
          <Formula mathml="<math><mi>V</mi><mo>=</mo><mfrac><mn>1</mn><mn>3</mn></mfrac><mi>&#8467;</mi><mi>w</mi><mi>h</mi></math>" />
        </Row>

        <ul className="flex flex-col gap-2 py-4 text-base text-text-2">
          <li>{t("The number of degrees of arc in a circle is 360.")}</li>
          <li>
            {radiansBefore}
            <span dangerouslySetInnerHTML={{ __html: "<math><mn>2</mn><mi>&#960;</mi></math>" }} />
            {radiansAfter}
          </li>
          <li>{t("The sum of the measures in degrees of the angles of a triangle is 180.")}</li>
        </ul>
      </div>
    </FloatingPanel>
  );
}
