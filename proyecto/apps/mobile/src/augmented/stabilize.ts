// Final stabilizer of what is drawn: filters the screen geometry of each code (QR outline, card corners
// after perspective and separation, guide line) and holds it still while it moves less than a dead band.
// The card is several times bigger than its QR, so detection noise grows on its far edge; this removes it
// where it shows. Pure.
import { euroStep, type EuroParams, type EuroState } from './one-euro.ts';
import { SLOT } from './scene.ts';

export type StableState = { filters: EuroState[]; out: number[] };

/** Gentler than the corner filter: the input is already smooth, only the amplified wobble is left. */
export const STABLE_EURO: EuroParams = { minCutoff: 0.6, beta: 0.02, dCutoff: 1 };
/** Below this movement (px) a point stays where it is drawn. */
export const DEAD_BAND = 1.2;

/** Points (x index) of each shape in a scene slot; a shape moves or holds as a whole, so it never warps. */
const SHAPES = [[0, 2, 4, 6], [8, 10, 12, 14], [16, 18], [20, 22, 24, 26]];

export function stabilize(
  states: Map<string, StableState>, scene: Record<string, number[]>, now: number,
  params: EuroParams = STABLE_EURO, deadBand = DEAD_BAND,
): { scene: Record<string, number[]>; states: Map<string, StableState> } {
  const next = new Map<string, StableState>();
  const out: Record<string, number[]> = {};
  for (const key in scene) {
    const v = scene[key];
    let prev = states.get(key);
    // A card that just appeared (or vanished) restarts its filter instead of sliding from (0,0).
    if (prev && (prev.out[SLOT.hasCard] !== v[SLOT.hasCard] || prev.out[SLOT.hasLine] !== v[SLOT.hasLine] || prev.out[SLOT.hasShadow] !== v[SLOT.hasShadow] || prev.out[SLOT.big] !== v[SLOT.big])) prev = undefined;
    const filters: EuroState[] = [];
    const result = v.slice();
    for (const shape of SHAPES) {
      for (const i of shape) {
        filters[i] = euroStep(prev?.filters[i], v[i], now, params);
        filters[i + 1] = euroStep(prev?.filters[i + 1], v[i + 1], now, params);
      }
      // Hold the whole shape while none of its points moved past the dead band.
      const held = !!prev && shape.every((i) => Math.hypot(filters[i].value - prev!.out[i], filters[i + 1].value - prev!.out[i + 1]) < deadBand);
      for (const i of shape) {
        result[i] = held ? prev!.out[i] : filters[i].value;
        result[i + 1] = held ? prev!.out[i + 1] : filters[i + 1].value;
      }
    }
    next.set(key, { filters, out: result });
    out[key] = result;
  }
  return { scene: out, states: next };
}
