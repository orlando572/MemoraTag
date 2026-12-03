// One Euro filter (Casiez et al., 2012): removes jitter when a signal is almost still and follows it
// without lag when it moves fast. Used on the QR corners so the cards stop trembling. Pure.

export type EuroState = { value: number; deriv: number; time: number };
/** minCutoff (Hz): smoothing at rest. beta: how much speed (px/s) relaxes it. dCutoff (Hz): smoothing of the speed. */
export type EuroParams = { minCutoff: number; beta: number; dCutoff: number };

export const EURO: EuroParams = { minCutoff: 1.2, beta: 0.01, dCutoff: 1 };

const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

/** Next filtered value of `x` measured at `time` (ms). */
export function euroStep(prev: EuroState | undefined, x: number, time: number, p: EuroParams = EURO): EuroState {
  if (!prev) return { value: x, deriv: 0, time };
  const dt = Math.max((time - prev.time) / 1000, 1e-3);
  const deriv = prev.deriv + alpha(p.dCutoff, dt) * ((x - prev.value) / dt - prev.deriv);
  const cutoff = p.minCutoff + p.beta * Math.abs(deriv);
  return { value: prev.value + alpha(cutoff, dt) * (x - prev.value), deriv, time };
}
