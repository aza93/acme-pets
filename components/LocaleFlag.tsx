import { useId } from 'react';

// Inline SVG flags for the locale switcher (no emoji: rendering varies across
// platforms and Windows shows letter codes instead of flags).
// Simplified but accurate national colors, 3:2 ratio, rounded corners.

const FLAG_SHAPES: Record<string, React.ReactNode> = {
  fr: (
    <>
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect width="8" height="16" fill="#0055A4" />
      <rect x="16" width="8" height="16" fill="#EF4135" />
    </>
  ),
  en: (
    <>
      <rect width="24" height="16" fill="#012169" />
      <path d="M0,0 L24,16 M24,0 L0,16" stroke="#FFFFFF" strokeWidth="3.2" />
      <path d="M0,0 L24,16 M24,0 L0,16" stroke="#C8102E" strokeWidth="1.4" />
      <path d="M12,0 V16 M0,8 H24" stroke="#FFFFFF" strokeWidth="5.2" />
      <path d="M12,0 V16 M0,8 H24" stroke="#C8102E" strokeWidth="3" />
    </>
  ),
  es: (
    <>
      <rect width="24" height="16" fill="#F1BF00" />
      <rect width="24" height="4" fill="#AA151B" />
      <rect y="12" width="24" height="4" fill="#AA151B" />
    </>
  ),
  it: (
    <>
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect width="8" height="16" fill="#009246" />
      <rect x="16" width="8" height="16" fill="#CE2B37" />
    </>
  ),
  pt: (
    <>
      <rect width="24" height="16" fill="#FF0000" />
      <rect width="9.6" height="16" fill="#046A38" />
      <circle cx="9.6" cy="8" r="3.1" fill="none" stroke="#FFE900" strokeWidth="1.2" />
      <rect x="8.3" y="6.4" width="2.6" height="3.2" rx="0.9" fill="#FFFFFF" stroke="#FF0000" strokeWidth="0.6" />
    </>
  ),
};

export function LocaleFlag({ locale, className }: { locale: string; className?: string }) {
  const clipId = useId();
  const shapes = FLAG_SHAPES[locale] ?? FLAG_SHAPES.fr;

  return (
    <svg
      viewBox="0 0 24 16"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <clipPath id={clipId}>
        <rect width="24" height="16" rx="2.5" />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        {shapes}
        {/* Subtle inner border so light bands stay visible on white backgrounds */}
        <rect width="24" height="16" rx="2.5" fill="none" stroke="rgba(15, 23, 42, 0.18)" strokeWidth="1" />
      </g>
    </svg>
  );
}
