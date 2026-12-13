/**
 * "KEYSTONES" wordmark for the sign-in sheet (replaces the diamond).
 * Chiselled, angular capitals (no curves, chamfered S and O, like cut stone),
 * thin strokes, all the same size, each one symmetrical and narrowing upward
 * like a pyramid.
 * Drawn as strokes on a grid, so it needs no font.
 */

type Pt = [number, number];
/** Each glyph: polylines on a unit box (x 0–1, y 0–1 from the top). */
const GLYPHS: Record<string, Pt[][]> = {
  K: [[[0, 0], [0, 1]], [[1, 0], [0, 0.58]], [[0.36, 0.38], [1, 1]]],
  E: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [0.82, 0.5]]],
  Y: [[[0, 0], [0.5, 0.5], [1, 0]], [[0.5, 0.5], [0.5, 1]]],
  S: [[[1, 0.14], [0.86, 0], [0.14, 0], [0, 0.14], [0, 0.36], [0.14, 0.5], [0.86, 0.5], [1, 0.64], [1, 0.86], [0.86, 1], [0.14, 1], [0, 0.86]]],
  T: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]],
  O: [[[0.2, 0], [0.8, 0], [1, 0.2], [1, 0.8], [0.8, 1], [0.2, 1], [0, 0.8], [0, 0.2], [0.2, 0]]],
  N: [[[0, 1], [0, 0], [1, 1], [1, 0]]],
};

const WORD = "KEYSTONES";
const BASE = 100; // height of the centre letter
const TAPER = 0.7; // top width / base width: every letter narrows upward, like a pyramid
const ASPECT = 0.5; // letter width / height (condensed, monumental)
const WEIGHT = 0.08; // stroke / height (thin)
const GAP = 0.2; // space between letters / height

function layout() {
  let x = 0;
  const letters = [...WORD].map((ch) => {
    const h = BASE; // every letter the same size
    const w = (ch === "T" || ch === "Y" ? 0.6 : ch === "O" ? 0.56 : ASPECT) * h;
    const at = x;
    x += w + GAP * h;
    return { ch, h, w, x: at };
  });
  const last = letters[letters.length - 1];
  return { letters, width: last.x + last.w };
}

const { letters, width } = layout();

/** Returns the <svg> element itself (not a component): Privy only accepts an svg or img element as its logo. */
export function keystonesWordmark(className?: string) {
  return (
    <svg
      className={["keystones-wordmark", className].filter(Boolean).join(" ")}
      viewBox={`0 0 ${width.toFixed(1)} ${BASE}`}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="KEYSTONES"
      fill="none"
      stroke="currentColor"
      strokeLinejoin="miter"
      strokeLinecap="square"
    >
      {letters.map(({ ch, h, w, x }, i) => {
        const t = WEIGHT * h;
        const top = BASE - h;
        // Trapezoid letter box: full width at the base, TAPER of it at the top.
        const px = (p: Pt) => {
          const span = (w - t) * (TAPER + (1 - TAPER) * p[1]);
          return `${(x + w / 2 + (p[0] - 0.5) * span).toFixed(2)},${(top + t / 2 + p[1] * (h - t)).toFixed(2)}`;
        };
        return (
          <g key={i} strokeWidth={t.toFixed(2)}>
            {GLYPHS[ch].map((line, j) => <polyline key={j} points={line.map(px).join(" ")} />)}
          </g>
        );
      })}
    </svg>
  );
}
