import React from 'react';

export type LogoType = 'apple' | 'nvda' | 'nflx' | 'amak' | 'generic';

export const LOGO_SRC: Record<string, string> = {
  apple: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/apple.svg',
  nvda: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/nvidia.svg',
  nflx: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/netflix.svg',
};

export function logoTypeOf(ticker: string): LogoType {
  switch ((ticker || '').toUpperCase()) {
    case 'AAPL':
      return 'apple';
    case 'NVDA':
      return 'nvda';
    case 'NFLX':
      return 'nflx';
    case 'AMAK':
      return 'amak';
    default:
      return 'generic';
  }
}

export function AmakGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <polygon points="12,2 22,20 2,20" stroke="#E5A93C" strokeWidth="2" fill="#0A3254" />
      <polygon points="12,7 18,18 6,18" fill="#E5A93C" />
      <circle cx="12" cy="14" r="2" fill="#0A3254" />
    </svg>
  );
}
