import "./Brand.css";

/**
 * The Personal Dashboard logo (2026-12-17, "Horizon tile"): a rounded tile holding a half-risen
 * sun over a horizon, with a short timeline beneath. Colors come from the page's tokens (ink,
 * accent, and the amber `--mark-warning` for the sun), so light, Desert clay and dark each get
 * their own without a second drawing. `src/app/icon.svg` is the same mark as the tab icon.
 */
export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="brandmark" width={size} height={size} viewBox="0 0 48 48" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect className="brandmark__ink" x="5" y="5" width="38" height="38" rx="9" strokeWidth="3" />
      <path className="brandmark__sun" d="M15 29A9 9 0 0 1 33 29Z" />
      <path className="brandmark__ink" d="M10 29H38" strokeWidth="3" />
      <path className="brandmark__accent" d="M13 35H19M23 35H33" strokeWidth="3" />
    </svg>
  );
}

/** The logo above My day's top card: mark plus "Personal Dashboard". Not a heading: the greeting stays the page's h1. */
export function Brand() {
  return (
    <div className="brand" role="img" aria-label="Personal Dashboard">
      <BrandMark />
      <span className="brand__name" aria-hidden="true">Personal <span className="brand__soft">Dashboard</span></span>
    </div>
  );
}
