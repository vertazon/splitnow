export const colors = {
  bg: '#0D0D0D',
  card: '#161616',
  cardElevated: '#1C1C1C',
  border: 'rgba(255,255,255,0.07)',
  borderEmphasis: 'rgba(255,255,255,0.12)',
  accent: '#00D6A0',                        // slightly warmer green (was #00D49A)
  accentDim: 'rgba(0,214,160,0.10)',
  accentMid: 'rgba(0,214,160,0.22)',
  text: '#F8F8F6',                          // warm white (was #F2F2F2)
  text2: '#9E9C94',                         // warm mid-gray (was #888888)
  text3: '#97958C',                         // warm label gray (was #4A4A4A — was too dark)
  danger: '#FF5959',
  dangerDim: 'rgba(255,89,89,0.10)',
  dangerBorder: 'rgba(255,89,89,0.15)',
  blue: '#5B9FFF',
  purple: '#A87CFF',
  orange: '#FF9A3C',
} as const;

export const avatarColors = {
  green: { bg: 'rgba(0,214,160,0.12)', text: '#00D6A0' },
  blue:  { bg: 'rgba(91,159,255,0.12)', text: '#5B9FFF' },
  purple:{ bg: 'rgba(168,124,255,0.12)', text: '#A87CFF' },
  orange:{ bg: 'rgba(255,154,60,0.12)', text: '#FF9A3C' },
} as const;
