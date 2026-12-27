interface CineMatchLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: "h-7 w-7", text: "text-base" },
  md: { box: "h-8 w-8", text: "text-lg" },
  lg: { box: "h-10 w-10", text: "text-xl" },
} as const;

export function CineMatchLogo({
  size = "md",
  showWordmark = true,
  className = "",
}: CineMatchLogoProps) {
  const dims = SIZE_MAP[size];

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`${dims.box} shrink-0`}
      >
        <defs>
          <linearGradient
            id="cm-brand-grad"
            x1="6"
            y1="8"
            x2="58"
            y2="56"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
        <rect
          x="4"
          y="8"
          width="56"
          height="48"
          rx="13"
          fill="#08090D"
          stroke="url(#cm-brand-grad)"
          strokeWidth="4"
        />
        <rect
          x="11"
          y="15"
          width="4"
          height="6"
          rx="1.5"
          fill="#8B5CF6"
          opacity="0.85"
        />
        <rect
          x="11"
          y="29"
          width="4"
          height="6"
          rx="1.5"
          fill="#8B5CF6"
          opacity="0.6"
        />
        <rect
          x="11"
          y="43"
          width="4"
          height="6"
          rx="1.5"
          fill="#8B5CF6"
          opacity="0.85"
        />
        <path d="M25 20L47 32L25 44V20Z" fill="url(#cm-brand-grad)" />
        <circle cx="49" cy="32" r="3.5" fill="#F8FAFC" />
      </svg>
      {showWordmark ? (
        <span
          className={`${dims.text} font-semibold tracking-tight text-[#F8FAFC]`}
        >
          Cine<span className="text-[#8B5CF6]">Match</span>
        </span>
      ) : null}
    </span>
  );
}
