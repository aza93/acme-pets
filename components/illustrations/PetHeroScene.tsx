// Flat vector hero scene, drawn to match the logo exactly: same deep orange
// (#fb6c1f), leaf green (#52ad4c), warm yellow (#fcb428), rounded geometry
// and the negative-paw motif from the wordmark's "o". No AI images.
export default function PetHeroScene({
  className,
  label = 'Un chien et un chat devant leur gamelle de ration maison',
}: {
  className?: string;
  label?: string;
}) {
  return (
    <svg
      viewBox="0 0 560 440"
      className={className}
      role="img"
      aria-label={label}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* soft brand backdrop */}
      <circle cx="280" cy="215" r="205" fill="#fb6c1f" opacity="0.07" />
      <circle cx="280" cy="215" r="150" fill="#fcb428" opacity="0.08" />

      {/* floating brand accents (same vocabulary as the logo) */}
      <circle cx="84" cy="84" r="11" fill="#fcb428" />
      <circle cx="484" cy="106" r="8" fill="#52ad4c" />
      <path d="M462 306c14-9 27-4 27-4s-2 14-15 20-26 3-26 3 1-11 14-19Z" fill="#52ad4c" />
      <g fill="#fb6c1f" opacity="0.85">
        <ellipse cx="86" cy="312" rx="8" ry="6.5" />
        <circle cx="75" cy="302" r="3.6" />
        <circle cx="86" cy="298" r="3.8" />
        <circle cx="97" cy="302" r="3.6" />
      </g>

      {/* ---- DOG (left) — flat, rounded, logo-orange family ---- */}
      <g>
        <ellipse cx="130" cy="196" rx="26" ry="42" fill="#d9530f" transform="rotate(-18 130 196)" />
        <ellipse cx="242" cy="196" rx="26" ry="42" fill="#d9530f" transform="rotate(18 242 196)" />
        <circle cx="186" cy="200" r="78" fill="#fb6c1f" />
        <ellipse cx="186" cy="232" rx="46" ry="38" fill="#fff7ed" />
        <ellipse cx="186" cy="212" rx="13" ry="10" fill="#7c2d12" />
        <circle cx="160" cy="186" r="9" fill="#2b1a12" />
        <circle cx="212" cy="186" r="9" fill="#2b1a12" />
        <circle cx="163" cy="183" r="3" fill="#fff" />
        <circle cx="215" cy="183" r="3" fill="#fff" />
        <path d="M186 222c1 11 10 17 19 15" stroke="#7c2d12" strokeWidth="4" strokeLinecap="round" />
        {/* happy tongue */}
        <path d="M178 244c0 9 7 14 14 13 0-8-5-13-14-13Z" fill="#f97362" />
      </g>

      {/* ---- CAT (right) — warm grey, green eyes like the leaf ---- */}
      <g>
        <path d="M348 142l-4-46 38 30Z" fill="#8d7f74" />
        <path d="M442 142l4-46-38 30Z" fill="#8d7f74" />
        <path d="M352 138l-2-28 22 18Z" fill="#fcb428" />
        <path d="M438 138l2-28-22 18Z" fill="#fcb428" />
        <circle cx="395" cy="186" r="68" fill="#b3a396" />
        <ellipse cx="395" cy="214" rx="38" ry="30" fill="#fff7ed" />
        <path d="M395 202l-8 9 8 7 8-7Z" fill="#e0643c" />
        <ellipse cx="375" cy="180" rx="8" ry="11" fill="#3d7a37" />
        <ellipse cx="415" cy="180" rx="8" ry="11" fill="#3d7a37" />
        <circle cx="375" cy="177" r="2.6" fill="#fff" />
        <circle cx="415" cy="177" r="2.6" fill="#fff" />
        <g stroke="#8d7f74" strokeWidth="3" strokeLinecap="round">
          <path d="M362 214h-34" />
          <path d="M362 222l-32 7" />
          <path d="M428 214h34" />
          <path d="M428 222l32 7" />
        </g>
      </g>

      {/* ---- BOWL — the logo's bowl, scaled up, with the negative paw ---- */}
      <ellipse cx="280" cy="382" rx="168" ry="20" fill="#7c2d12" opacity="0.08" />
      <path d="M128 330h304a12 12 0 0 1 12 12 62 62 0 0 1-62 50H178a62 62 0 0 1-62-50 12 12 0 0 1 12-12Z" fill="#fb6c1f" />
      <ellipse cx="280" cy="330" rx="164" ry="34" fill="#fb6c1f" />
      <ellipse cx="280" cy="326" rx="138" ry="26" fill="#e0530e" />
      {/* food */}
      <ellipse cx="280" cy="322" rx="126" ry="22" fill="#a63f08" />
      <g>
        <circle cx="228" cy="317" r="11" fill="#fcb428" />
        <circle cx="262" cy="325" r="10" fill="#f6a11a" />
        <circle cx="298" cy="315" r="11" fill="#fcb428" />
        <circle cx="332" cy="323" r="9" fill="#f6a11a" />
        <circle cx="246" cy="329" r="7" fill="#e08d0e" />
        <circle cx="314" cy="328" r="7" fill="#e08d0e" />
      </g>
      {/* leaf garnish — identical to the logo's leaf */}
      <path d="M300 296c16-10 30-5 30-5s-2 16-17 22-29 4-29 4 1-12 16-21Z" fill="#52ad4c" />
      {/* negative paw on the bowl front — echo of the wordmark's "o" */}
      <g fill="#fff7ed">
        <ellipse cx="280" cy="368" rx="12" ry="9" />
        <ellipse cx="264" cy="356" rx="5" ry="6.4" />
        <ellipse cx="273" cy="350" rx="5.4" ry="6.8" />
        <ellipse cx="287" cy="350" rx="5.4" ry="6.8" />
        <ellipse cx="296" cy="356" rx="5" ry="6.4" />
      </g>
    </svg>
  );
}
