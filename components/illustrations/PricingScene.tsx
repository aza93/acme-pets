// Flat vector scene: a happy dog behind a weekly meal-planner card, with a
// discreet golden star for the Premium plan — an "organised week" motif for the
// pricing page. Same brand palette, rounded geometry, leaf accent, paw print and
// floating dots as the logo and the other illustration scenes. The gaze rests
// low and inward on the planner (soft look, never at the viewer). No AI images.
export default function PricingScene({
  className,
  label = 'Un chien content devant le planning des recettes de la semaine, avec une étoile Premium discrète',
}: {
  className?: string;
  label?: string;
}) {
  return (
    <svg
      viewBox="0 0 460 400"
      className={className}
      role="img"
      aria-label={label}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* soft brand backdrop */}
      <circle cx="230" cy="196" r="172" fill="#fb6c1f" opacity="0.07" />
      <circle cx="230" cy="196" r="120" fill="#fcb428" opacity="0.08" />

      {/* floating brand accents (same vocabulary as the logo) */}
      <circle cx="72" cy="104" r="9" fill="#52ad4c" />
      <circle cx="392" cy="120" r="8" fill="#fcb428" />
      <path d="M64 300c14-9 27-4 27-4s-2 14-15 20-26 3-26 3 1-11 14-19Z" fill="#52ad4c" />
      <g fill="#fb6c1f" opacity="0.8">
        <ellipse cx="406" cy="316" rx="8" ry="6.5" />
        <circle cx="395" cy="306" r="3.6" />
        <circle cx="406" cy="302" r="3.8" />
        <circle cx="417" cy="306" r="3.6" />
      </g>

      {/* discreet premium sparkles */}
      <path d="M96 176l3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" fill="#fcb428" opacity="0.85" />
      <circle cx="368" cy="86" r="4" fill="#fcb428" opacity="0.8" />

      {/* ground shadow */}
      <ellipse cx="230" cy="386" rx="150" ry="14" fill="#7c2d12" opacity="0.08" />

      {/* ---- DOG body (behind the planner) ---- */}
      <path d="M158 322c0-56 32-96 72-96s72 40 72 96c0 6-4 8-9 8H167c-5 0-9-3-9-8Z" fill="#fb6c1f" />

      {/* ---- DOG head (leaning over the planner, soft gaze low and inward) ---- */}
      <g>
        <ellipse cx="192" cy="150" rx="20" ry="38" fill="#d9530f" transform="rotate(-20 192 150)" />
        <ellipse cx="268" cy="150" rx="20" ry="38" fill="#d9530f" transform="rotate(20 268 150)" />
        <circle cx="230" cy="176" r="56" fill="#fb6c1f" />
        <ellipse cx="230" cy="202" rx="32" ry="25" fill="#fff7ed" />
        <ellipse cx="230" cy="190" rx="10" ry="7.5" fill="#7c2d12" />
        <path d="M230 197c1 9 9 14 17 12" stroke="#7c2d12" strokeWidth="4" strokeLinecap="round" />
        <path d="M222 208c0 8 6 12 13 11 0-7-5-11-13-11Z" fill="#f97362" />
        {/* Eyes: pupils sit low and turned slightly inward toward the planner
            below — a gentle, half-lidded look, never fixed on the viewer. */}
        <circle cx="209" cy="167" r="7.5" fill="#2b1a12" />
        <circle cx="251" cy="167" r="7.5" fill="#2b1a12" />
        <circle cx="211.5" cy="164.5" r="2.2" fill="#fff" />
        <circle cx="253.5" cy="164.5" r="2.2" fill="#fff" />
        <path d="M200 162q9 -7 18 0" stroke="#e0530e" strokeWidth="4.5" strokeLinecap="round" fill="none" />
        <path d="M242 162q9 -7 18 0" stroke="#e0530e" strokeWidth="4.5" strokeLinecap="round" fill="none" />
      </g>

      {/* collar with a leaf-green band and golden tag */}
      <rect x="196" y="222" width="68" height="13" rx="6.5" fill="#52ad4c" />
      <circle cx="230" cy="245" r="7" fill="#fcb428" />

      {/* ---- WEEKLY PLANNER CARD (in front) ---- */}
      <g>
        {/* card */}
        <rect x="96" y="256" width="268" height="120" rx="16" fill="#fff7ed" stroke="#f2b98a" strokeWidth="2" />
        {/* header bar */}
        <path d="M96 272a16 16 0 0 1 16-16h236a16 16 0 0 1 16 16v14H96Z" fill="#fb6c1f" />
        <rect x="112" y="266" width="70" height="10" rx="5" fill="#fff7ed" opacity="0.9" />
        {/* discreet golden star (premium) on the header */}
        <path d="M338 262l3.2 9.6 10.1.2-8.1 6.1 3 9.7-8.2-5.9-8.2 5.9 3-9.7-8.1-6.1 10.1-.2Z" fill="#fcb428" />
        {/* week grid: 7 day cells, some ticked (planned menus) */}
        <g>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const x = 110 + i * 35;
            return <rect key={i} x={x} y={300} width={26} height={58} rx={7} fill="#ffffff" stroke="#ffd9b0" strokeWidth={1.6} />;
          })}
        </g>
        {/* a little food dot on each day + a few green check ticks */}
        <g fill="#fcb428">
          <circle cx="123" cy="316" r="4.5" />
          <circle cx="158" cy="316" r="4.5" />
          <circle cx="193" cy="316" r="4.5" />
          <circle cx="228" cy="316" r="4.5" />
          <circle cx="263" cy="316" r="4.5" />
          <circle cx="298" cy="316" r="4.5" />
          <circle cx="333" cy="316" r="4.5" />
        </g>
        <g stroke="#52ad4c" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M117 338l4 5 8-9" />
          <path d="M152 338l4 5 8-9" />
          <path d="M187 338l4 5 8-9" />
          <path d="M222 338l4 5 8-9" />
          <path d="M257 338l4 5 8-9" />
        </g>
      </g>
    </svg>
  );
}
