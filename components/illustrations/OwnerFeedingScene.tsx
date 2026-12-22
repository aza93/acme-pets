// Flat vector scene: an owner kneeling to serve the bowl to a happy dog.
// Same brand palette and rounded geometry as the logo. No AI images.
export default function OwnerFeedingScene({
  className,
  label = 'Un maître sert sa gamelle à son chien',
}: {
  className?: string;
  label?: string;
}) {
  return (
    <svg
      viewBox="0 0 640 420"
      className={className}
      role="img"
      aria-label={label}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="320" cy="210" r="195" fill="#fcb428" opacity="0.08" />
      <circle cx="320" cy="210" r="140" fill="#fb6c1f" opacity="0.06" />

      {/* accents */}
      <circle cx="96" cy="86" r="9" fill="#52ad4c" />
      <circle cx="548" cy="120" r="10" fill="#fcb428" />
      <g fill="#fb6c1f" opacity="0.7">
        <ellipse cx="546" cy="308" rx="7" ry="5.6" />
        <circle cx="537" cy="300" r="3.1" />
        <circle cx="546" cy="296" r="3.3" />
        <circle cx="555" cy="300" r="3.1" />
      </g>

      {/* ---- OWNER (kneeling, offering the bowl) ---- */}
      <g>
        {/* legs (kneel) */}
        <path d="M150 356c0-34 22-56 52-56h20v56Z" fill="#3f6f8e" />
        <rect x="150" y="344" width="96" height="18" rx="9" fill="#3f6f8e" />
        {/* torso */}
        <path d="M168 236c0-30 25-52 56-52s54 22 54 54v66c0 18-14 30-32 30h-46c-18 0-32-12-32-30Z" fill="#52ad4c" />
        {/* head */}
        <circle cx="226" cy="152" r="42" fill="#f0b48e" />
        <path d="M186 138c4-26 26-40 44-40s36 12 41 34c-14 8-30 10-45 6-12-4-27-4-40 0Z" fill="#5b3a26" />
        <circle cx="212" cy="152" r="4.5" fill="#2b1a12" />
        <circle cx="240" cy="152" r="4.5" fill="#2b1a12" />
        <path d="M216 172c4 5 14 5 19 0" stroke="#8a5a3a" strokeWidth="4" strokeLinecap="round" />
        {/* offering arms holding the bowl */}
        <path d="M262 232c26 6 46 24 54 44l-24 16c-10-18-24-30-40-34Z" fill="#f0b48e" />
        <path d="M196 240c-4 22 2 42 14 56l24-12c-9-12-13-26-10-40Z" fill="#f0b48e" />
      </g>

      {/* ---- BOWL between them ---- */}
      <ellipse cx="352" cy="392" rx="96" ry="12" fill="#7c2d12" opacity="0.08" />
      <path d="M282 340h140a8 8 0 0 1 8 8 42 42 0 0 1-42 36h-72a42 42 0 0 1-42-36 8 8 0 0 1 8-8Z" fill="#fb6c1f" />
      <ellipse cx="352" cy="340" rx="78" ry="18" fill="#fb6c1f" />
      <ellipse cx="352" cy="337" rx="62" ry="12" fill="#e0530e" />
      <g>
        <circle cx="330" cy="334" r="7" fill="#fcb428" />
        <circle cx="352" cy="338" r="6" fill="#f6a11a" />
        <circle cx="372" cy="333" r="7" fill="#fcb428" />
      </g>
      <path d="M368 318c10-7 20-3 20-3s-1 10-11 14-19 3-19 3 0-8 10-14Z" fill="#52ad4c" />

      {/* ---- HAPPY DOG (right, tail wagging) ---- */}
      <g>
        {/* wagging tail — base sits inside the body (drawn first, so the body
            fill below covers the join and the tail reads as attached) */}
        <path d="M548 312c30-6 46-34 42-66" stroke="#d9530f" strokeWidth="14" strokeLinecap="round" fill="none" />
        {/* body */}
        <path d="M448 372c0-52 34-88 78-88 32 0 52 22 52 54v34c0 8-6 14-14 14H462c-8 0-14-6-14-14Z" fill="#fb6c1f" />
        {/* front paws */}
        <rect x="452" y="352" width="20" height="34" rx="10" fill="#e0530e" />
        <rect x="486" y="352" width="20" height="34" rx="10" fill="#e0530e" />
        {/* head leaning toward the bowl */}
        <circle cx="466" cy="266" r="50" fill="#fb6c1f" />
        <ellipse cx="452" cy="288" rx="28" ry="22" fill="#fff7ed" />
        <ellipse cx="444" cy="278" rx="9" ry="7" fill="#7c2d12" />
        <circle cx="452" cy="252" r="7" fill="#2b1a12" />
        <circle cx="484" cy="256" r="7" fill="#2b1a12" />
        <circle cx="454" cy="250" r="2.4" fill="#fff" />
        <circle cx="486" cy="254" r="2.4" fill="#fff" />
        {/* floppy ear */}
        <ellipse cx="502" cy="242" rx="18" ry="30" fill="#d9530f" transform="rotate(24 502 242)" />
        {/* happy open mouth */}
        <path d="M448 296c4 7 14 8 20 3" stroke="#7c2d12" strokeWidth="4" strokeLinecap="round" />
      </g>

      {/* little hearts between owner and dog */}
      <path d="M330 208c-8-6-11-11-11-16a7 7 0 0 1 12-5 7 7 0 0 1 12 5c0 5-4 10-13 16Z" fill="#f97362" />
      <path d="M362 184c-6-4-8-8-8-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 3-3 7-10 11Z" fill="#fcb428" />
    </svg>
  );
}
