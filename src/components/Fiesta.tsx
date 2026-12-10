import { useId } from "react";

interface PropProps {
  className?: string;
}

function cleanId(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "");
}

/** A glossy avocado half with a 3D-looking pit. */
export function Avocado({ className = "" }: PropProps) {
  const id = cleanId(useId());
  return (
    <svg
      className={`fiesta-prop ${className}`}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="60" cy="106" rx="36" ry="8" fill="#232a25" opacity=".18" />
      <path
        d="M60 16c17 0 36 31 36 52 0 23-16 37-36 37S24 91 24 68c0-21 19-52 36-52Z"
        fill={`url(#avo-skin-${id})`}
        stroke="#2c5738"
        strokeWidth="5"
      />
      <path
        d="M60 25c13 0 29 27 29 44 0 18-13 29-29 29S31 87 31 69c0-17 16-44 29-44Z"
        fill={`url(#avo-flesh-${id})`}
      />
      <circle cx="60" cy="71" r="17" fill={`url(#avo-pit-${id})`} stroke="#7a441e" strokeWidth="3" />
      <ellipse cx="54" cy="64" rx="6" ry="4" fill="#fff" opacity=".3" transform="rotate(-28 54 64)" />
      <path d="M41 42c5-9 11-14 19-17" stroke="#f4ffd9" strokeWidth="4" strokeLinecap="round" opacity=".38" />
      <path d="M60 16c3-7 10-11 18-11-2 9-8 14-18 15Z" fill="#3f6b52" />
      <defs>
        <linearGradient id={`avo-skin-${id}`} x1="36" y1="22" x2="90" y2="102" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5d8b45" />
          <stop offset="1" stopColor="#2c5738" />
        </linearGradient>
        <linearGradient id={`avo-flesh-${id}`} x1="40" y1="36" x2="82" y2="94" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f4f6bd" />
          <stop offset="1" stopColor="#c9d879" />
        </linearGradient>
        <radialGradient id={`avo-pit-${id}`} cx="0" cy="0" r="1" gradientTransform="translate(53 62) rotate(48) scale(26)">
          <stop stopColor="#c98343" />
          <stop offset="1" stopColor="#8b4d22" />
        </radialGradient>
      </defs>
    </svg>
  );
}

/** Molcajete with fresh salsa and a tortilla chip. */
export function SalsaBowl({ className = "" }: PropProps) {
  const id = cleanId(useId());
  return (
    <svg
      className={`fiesta-prop ${className}`}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="60" cy="107" rx="42" ry="8" fill="#232a25" opacity=".18" />
      <path d="M18 58h84l-8 28c-2 9-12 14-34 14s-32-5-34-14l-8-28Z" fill={`url(#bowl-${id})`} stroke="#3a423c" strokeWidth="5" />
      <ellipse cx="60" cy="58" rx="42" ry="17" fill="#4b544d" stroke="#3a423c" strokeWidth="4" />
      <ellipse cx="60" cy="57" rx="34" ry="12" fill={`url(#salsa-${id})`} />
      <g fill="#e04b32">
        <circle cx="43" cy="54" r="6" />
        <circle cx="63" cy="50" r="5" />
        <circle cx="78" cy="58" r="4.5" />
        <circle cx="55" cy="60" r="3.5" />
      </g>
      <g fill="#5b8b45">
        <circle cx="52" cy="48" r="2.6" />
        <circle cx="70" cy="54" r="2.4" />
        <circle cx="38" cy="60" r="2.2" />
        <circle cx="82" cy="50" r="2.1" />
      </g>
      <path d="M25 47c8-8 20-12 34-13" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".18" />
      <path d="M85 45l17-17 6 17-15 8Z" fill={`url(#chip-${id})`} stroke="#b47f2c" strokeWidth="2.5" />
      <defs>
        <linearGradient id={`bowl-${id}`} x1="30" y1="58" x2="90" y2="102" gradientUnits="userSpaceOnUse">
          <stop stopColor="#667067" />
          <stop offset="1" stopColor="#38413a" />
        </linearGradient>
        <radialGradient id={`salsa-${id}`} cx="0" cy="0" r="1" gradientTransform="translate(48 50) rotate(35) scale(44)">
          <stop stopColor="#f06a4a" />
          <stop offset="1" stopColor="#b93323" />
        </radialGradient>
        <linearGradient id={`chip-${id}`} x1="88" y1="30" x2="106" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f6d584" />
          <stop offset="1" stopColor="#d6a75d" />
        </linearGradient>
      </defs>
    </svg>
  );
}

interface DecorativeProps extends PropProps {
  size?: number;
}

/** Small cactus with a terracotta pot. */
export function Cactus({ className = "", size = 40 }: DecorativeProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M30 52V26c0-7 4-11 9-11s9 4 9 11v26"
        fill="#2f6b4f"
        stroke="#1f4d3b"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M30 38h-5c-5 0-8-3-8-8v-4"
        stroke="#2f6b4f"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M48 32h4c5 0 8 3 8 8v5"
        stroke="#2f6b4f"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path d="M36 24v20M42 24v20" stroke="rgba(255,255,255,.18)" strokeWidth="1.5" />
      <circle cx="39" cy="17" r="2.4" fill="#e0b25c" />
      <path d="M39 11v4M35 14h8" stroke="#e0b25c" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M24 52h24l-4 8H28l-4-8Z"
        fill="#b85c2e"
        stroke="#8f4520"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Star piñata with a short fringe. */
export function Pinata({ className = "", size = 56 }: DecorativeProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <path d="M32 3v9" stroke="#8c6314" strokeWidth="2" strokeLinecap="round" />
      <circle cx="32" cy="4" r="2" fill="#b85c2e" />
      <path
        d="M32 12l6 11 12 2-9 9 2 12-11-6-11 6 2-12-9-9 12-2 6-11Z"
        fill="#c9932f"
        stroke="#8f4520"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M32 20l4 7 8 1-6 6 1 8-7-4-7 4 1-8-6-6 8-1 4-7Z"
        fill="#f8e8dd"
      />
      <g stroke="#8f4520" strokeWidth="1.2" strokeLinecap="round">
        <path d="M20 44l-4 7M26 48l-2 8M38 48l2 8M44 44l4 7" />
      </g>
      <circle cx="18" cy="25" r="2" fill="#2f6b4f" />
      <circle cx="46" cy="25" r="2" fill="#1f3a56" />
      <circle cx="22" cy="38" r="1.8" fill="#b85c2e" />
      <circle cx="42" cy="38" r="1.8" fill="#2f6b4f" />
    </svg>
  );
}

const flagColors = [
  "#1F3A56",
  "#2F6B4F",
  "#B85C2E",
  "#C9932F",
  "#3C7A80",
  "#8F4520",
];

/** Papel picado bunting that sways gently above the client experience. */
export function PapelPicado() {
  return (
    <div className="papel-picado" aria-hidden="true">
      <span className="papel-picado__string" />
      {Array.from({ length: 14 }).map((_, index) => (
        <svg
          key={index}
          className="papel-picado__flag"
          viewBox="0 0 90 88"
          style={{ animationDelay: `${(index % 7) * -0.42}s` }}
        >
          <path d="M40 5h10v8H40z" fill={flagColors[index % flagColors.length]} />
          <path
            d="M5 12h80v47L75.5 71 66 59 56.5 71 47 59 37.5 71 28 59 18.5 71 9 59 5 63V12Z"
            fill={flagColors[index % flagColors.length]}
          />
          <g fill="#f3e9d5" opacity=".92">
            <circle cx="26" cy="27" r="4" />
            <circle cx="45" cy="27" r="5" />
            <circle cx="64" cy="27" r="4" />
            <path d="M45 37l5 8-5 8-5-8z" />
            <path d="M25 45h10v4H25zM55 45h10v4H55z" />
            <circle cx="26" cy="56" r="2.6" />
            <circle cx="64" cy="56" r="2.6" />
          </g>
        </svg>
      ))}
    </div>
  );
}

/** Thin serape stripe used across every role as a fiesta signature. */
export function FiestaStripe() {
  return <div className="fiesta-stripe" aria-hidden="true" />;
}
