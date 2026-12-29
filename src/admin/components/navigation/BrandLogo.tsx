import React, { useId } from 'react';
import { cn } from '../../lib/cn';

export interface BrandLogoProps {
  className?: string;
  size?: number;
}

/** Star Share brand SVG mark (isolated gradient/clipPath IDs via useId). */
export const BrandLogo: React.FC<BrandLogoProps> = ({ className, size = 28 }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `brand-bg-${uid}`;
  const blueId = `brand-blue-${uid}`;
  const purpleId = `brand-purple-${uid}`;
  const discId = `brand-disc-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role="img"
      aria-label="Star Share Logo"
      className={cn('shrink-0 select-none', className)}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="512" x2="512" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#72a8f5" />
          <stop offset=".36" stopColor="#5c80e4" />
          <stop offset=".64" stopColor="#776ec8" />
          <stop offset="1" stopColor="#c773a5" />
        </linearGradient>
        <radialGradient id={blueId} cx="512" cy="512" r="430" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2259dc" stopOpacity=".82" />
          <stop offset=".5" stopColor="#2259dc" stopOpacity=".28" />
          <stop offset="1" stopColor="#2259dc" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={purpleId} cx="0" cy="0" r="360" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#a66fb6" stopOpacity=".42" />
          <stop offset="1" stopColor="#a66fb6" stopOpacity="0" />
        </radialGradient>
        <clipPath id={discId}>
          <circle cx="256" cy="256" r="256" />
        </clipPath>
      </defs>
      <g transform="translate(0 512) scale(1 -1)">
        <g clipPath={`url(#${discId})`}>
          <circle cx="256" cy="256" r="256" fill={`url(#${bgId})`} />
          <rect width="512" height="512" fill={`url(#${blueId})`} />
          <rect width="512" height="512" fill={`url(#${purpleId})`} />
        </g>
        <path
          fill="#fff"
          d="M368 77 342 77 263 199 223 118 197 118 184 141 222 225 65 226 52 246 64 272 214 271 175 335 187 360 213 360 256 295 327 444 353 444 367 423 296 271 382 269 395 249 383 223 302 223 380 102Z"
        />
      </g>
    </svg>
  );
};
