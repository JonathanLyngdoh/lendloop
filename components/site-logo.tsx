/** LendLoop brand mark: two interlocking loops forming an infinity-like shape,
 *  representing sharing and the lending loop. Rendered in the brand accent color.
 */
export function SiteLogo({ className }: { className?: string }) {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className ?? ""}`}
    >
      <defs>
        <linearGradient id="ll-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--primary)" />
          <stop offset="100%" stopColor="oklch(0.45 0.16 260)" />
        </linearGradient>
      </defs>
      <path
        d="M11 16a5 5 0 1 1 10 0 5 5 0 0 1-10 0Zm-4 0a5 5 0 1 1 10 0 5 5 0 0 1-10 0Z"
        stroke="var(--primary)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="opacity-90"
      />
      <circle cx="9" cy="16" r="4.5" stroke="var(--primary)" strokeWidth="2" opacity="0.6" />
      <circle cx="23" cy="16" r="4.5" stroke="var(--primary)" strokeWidth="2" opacity="0.6" />
    </svg>
  );
}
