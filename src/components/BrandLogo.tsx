import React, { useState } from 'react';

export const JERVISE_LOGO_SRC = '/src/assets/images/jervise_logo_1797944967591.jpg';

interface BrandLogoProps {
  size?: number;
  className?: string;
  alt?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 28,
  className = '',
  alt = 'Jervise logo',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/25 via-zinc-900 to-zinc-950 border border-amber-500/40 text-amber-300 font-semibold ${className}`}
        aria-label={alt}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-3/5 w-3/5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <circle cx="12" cy="12" r="8" />
          <ellipse cx="12" cy="12" rx="8" ry="3.4" transform="rotate(-30 12 12)" />
          <ellipse cx="12" cy="12" rx="8" ry="3.4" transform="rotate(30 12 12)" />
          <circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none" />
        </svg>
      </span>
    );
  }

  return (
    <img
      src={JERVISE_LOGO_SRC}
      alt={alt}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-xl object-cover bg-[#0c0d10] ring-1 ring-amber-500/25 ${className}`}
      style={{ width: size, height: size }}
    />
  );
};
