/** The Strike mark: a falcon in its stoop, the dive that ends in a strike. */
export const MARK_PATH =
  "M62 32Q57 26.5 50 27L43 25.5Q31 12 11 3Q20 15 28 24L21 29L6 29.5L9 32L6 34.5L21 35L28 40Q20 49 11 61Q31 52 43 38.5L50 37Q57 37.5 62 32Z";
export const MARK_T = "translate(32 37) rotate(30) scale(0.82) translate(-34 -32)";

export function Mark({ className, title = "Strike" }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={title}>
      <g transform={MARK_T}>
        <path d={MARK_PATH} fill="currentColor" />
        <circle cx="53.5" cy="30.6" r="1.5" fill="var(--color-paper)" />
      </g>
    </svg>
  );
}
