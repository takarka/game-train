import type { DayTime, Weather } from './sky';

const svg = (s: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${s}</svg>`;
const SUN = '<circle cx="24" cy="24" r="10" fill="#ffc21f"/><path stroke="#ffc21f" stroke-width="4" stroke-linecap="round" d="M24 5v4m0 30v4M5 24h4m30 0h4M10.600 10.600l2.800 2.800m21.200 21.200 2.800 2.800m0-26.800-2.800 2.800M13.400 34.600l-2.800 2.800"/>';
const CLOUD = '<path fill="FILL" d="M14 32a8 8 0 0 1 .6-16A11 11 0 0 1 35 18.500 7 7 0 0 1 35 32z"/>';
/** Картинки для кнопок: ребёнок ещё не читает. */
export const ICONS: Record<Weather | DayTime, string> = {
  sunny: svg(SUN),
  day: svg(SUN),
  cloudy: svg('<circle cx="33" cy="16" r="8" fill="#ffc21f"/><g transform="translate(-2 5)">' + CLOUD.replace('FILL', '#fff') + '</g>'),
  rain: svg('<g transform="translate(0 -5)">' + CLOUD.replace('FILL', '#7d93a8') + '</g><path stroke="#2f86e0" stroke-width="4" stroke-linecap="round" d="m16 33-2 7m11-7-2 7m11-7-2 7"/>'),
  snow: svg('<g fill="none" stroke="#3f8fdc" stroke-width="4" stroke-linecap="round"><path d="M24 6v36M8.400 15l31.200 18m0-18L8.400 33"/><path d="m19 9 5 5 5-5M19 39l5-5 5 5"/></g>'),
  evening: svg('<path fill="#ff7a3c" d="M12 31a12 12 0 0 1 24 0z"/><path stroke="#ff7a3c" stroke-width="4" stroke-linecap="round" d="M24 9v4M8 17l3 3m29-3-3 3"/><path stroke="#b5476b" stroke-width="4" stroke-linecap="round" d="M7 37h34"/>'),
  night: svg('<path fill="#ffe08a" d="M31 6a18 18 0 1 0 11 25A15 15 0 0 1 31 6z"/><circle cx="38" cy="14" r="2.500" fill="#fff"/>'),
};
