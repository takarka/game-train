import { MathUtils } from 'three';

export const LENGTH = 420;   // путь от станции А (x = 0) до станции Б
export const SIGNAL_X = LENGTH - 42;
export const RIVER = 205;
/** Плавные изгибы дороги; у станций путь прямой. Та же формула есть в шейдере травы (nature.ts). */
export function trackZ(x: number) {
  const k = MathUtils.smoothstep(x, 25, 70) * (1 - MathUtils.smoothstep(x, LENGTH - 85, LENGTH - 35));
  return Math.sin(x * 0.045) * 4 * k;
}
export const trackYaw = (x: number) => -Math.atan2(trackZ(x + 0.2) - trackZ(x - 0.2), 0.4);
