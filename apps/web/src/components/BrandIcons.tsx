import React from "react";

/** Original geometric knot/orbital mark representing OmniChat AI unified workspace */
export function OmniChatMark({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <circle cx="14" cy="14" r="10.5" stroke="currentColor" strokeWidth="1.9" />
      <ellipse cx="14" cy="14" rx="10.5" ry="4.6" stroke="currentColor" strokeWidth="1.6" transform="rotate(-35 14 14)" />
      <ellipse cx="14" cy="14" rx="10.5" ry="4.6" stroke="currentColor" strokeWidth="1.6" transform="rotate(35 14 14)" />
      <circle cx="14" cy="14" r="2.2" fill="currentColor" />
    </svg>
  );
}

/** Warm terracotta starburst emblem for Claude-inspired mode greeting */
export function WarmStarburst({ className = "w-8 h-8" }: { className?: string }) {
  const rays = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} style={{ color: "var(--accent)" }} aria-hidden="true">
      <g transform="translate(18,18)">
        {rays.map((deg) => (
          <rect
            key={deg}
            x="-1.45"
            y="-14.5"
            width="2.9"
            height="10.8"
            rx="1.45"
            fill="currentColor"
            transform={`rotate(${deg})`}
          />
        ))}
        <circle r="3.4" fill="currentColor" />
      </g>
    </svg>
  );
}
