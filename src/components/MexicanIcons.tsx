type IconProps = {
  size?: number;
  className?: string;
  strokeWidth?: number;
};

const iconAttrs = (strokeWidth: number) => ({
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export function TacoIcon({ size = 18, className = "", strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      {...iconAttrs(strokeWidth)}
    >
      <path d="M3.5 12.5a8.5 8.5 0 0 1 17 0v3.6c0 .8-1 1.1-1.5.5l-1.3-1.7a1 1 0 0 0-1.6 0l-1.2 1.6a1 1 0 0 1-1.6 0l-1.2-1.6a1 1 0 0 0-1.6 0l-1.3 1.7c-.5.6-1.5.3-1.5-.5v-3.6Z" />
      <path d="M7.5 11.5c1.3-1.1 2.9-1.7 4.5-1.7s3.2.6 4.5 1.7" />
      <path d="M8.5 14.5c1 .4 2.2.6 3.5.6s2.5-.2 3.5-.6" />
    </svg>
  );
}

export function AgaveIcon({ size = 18, className = "", strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      {...iconAttrs(strokeWidth)}
    >
      <path d="M12 21c-3-3.5-4.5-7-4.5-10.5C7.5 7 9 4.5 12 2.5c3 2 4.5 4.5 4.5 8C16.5 14 15 17.5 12 21Z" />
      <path d="M12 21c-3.8-1.5-6.2-4-7.3-7M12 21c3.8-1.5 6.2-4 7.3-7M12 21V8" />
      <path d="M9.5 13.5 12 11l2.5 2.5" />
    </svg>
  );
}

export function ChileIcon({ size = 18, className = "", strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      {...iconAttrs(strokeWidth)}
    >
      <path d="M15 21c-4.5 0-8-3.3-8-8 0-2.2 1-4 2.4-5.1 1.1-.9 2.3-1.3 3.4-1.3 2.8 0 5.2 2.2 5.2 5.4 0 4-1 6.6-3 9Z" />
      <path d="M12.8 6.6c0-2 1.4-3.4 3.4-3.6M12.8 6.6c-1.2-.8-2.7-1-4-.5" />
    </svg>
  );
}

export function MaizeIcon({ size = 18, className = "", strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      {...iconAttrs(strokeWidth)}
    >
      <path d="M12 21c-2.7-2-4-4.7-4-8 0-4.4 1.5-7.9 4-9.9 2.5 2 4 5.5 4 9.9 0 3.3-1.3 6-4 8Z" />
      <path d="M10 8.5h4M9.5 11.5h5M10 14.5h4M10.5 17.5h3" />
      <path d="M8.2 6.5C6.5 8 5.5 10 5.5 12.5M15.8 6.5c1.7 1.5 2.7 3.5 2.7 6" />
    </svg>
  );
}

export function SalsaIcon({ size = 18, className = "", strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      {...iconAttrs(strokeWidth)}
    >
      <path d="M4.5 11h15l-1.3 6.2a4 4 0 0 1-3.9 3.1H9.7a4 4 0 0 1-3.9-3.1L4.5 11Z" />
      <path d="M3 11h18M8.5 8c.5-1.4 1.8-2.3 3.5-2.3S15 6.6 15.5 8" />
      <path d="M9 14.5c.9.5 1.9.8 3 .8s2.1-.3 3-.8" />
    </svg>
  );
}

export function DrinkIcon({ size = 18, className = "", strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      {...iconAttrs(strokeWidth)}
    >
      <path d="M6.5 8h11l-1 11.2a2 2 0 0 1-2 1.8h-5a2 2 0 0 1-2-1.8L6.5 8Z" />
      <path d="M5 8h14M14.5 8l2-5M9 12.5c1 .7 2 1 3 1" />
    </svg>
  );
}
