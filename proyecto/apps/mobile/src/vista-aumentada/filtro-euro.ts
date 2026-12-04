// Filtro One Euro (Casiez et al., 2012): quita el temblor cuando la señal está quieta y la sigue sin retraso
// cuando se mueve rápido. Se usa en las esquinas de los QR para que las tarjetas no tiemblen. Puro.

export type EstadoEuro = { valor: number; derivada: number; tiempo: number };
/** corteMin (Hz): suavizado en reposo. beta: cuánto lo relaja la velocidad. corteDerivada (Hz): suavizado de la velocidad. */
export type ParametrosEuro = { corteMin: number; beta: number; corteDerivada: number };

export const EURO: ParametrosEuro = { corteMin: 1.2, beta: 0.01, corteDerivada: 1 };

const alfa = (corte: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * corte * dt));

/** Siguiente valor filtrado de `x`, medido en `tiempo` (ms). */
export function pasoEuro(anterior: EstadoEuro | undefined, x: number, tiempo: number, p: ParametrosEuro = EURO): EstadoEuro {
  if (!anterior) return { valor: x, derivada: 0, tiempo };
  const dt = Math.max((tiempo - anterior.tiempo) / 1000, 1e-3);
  const derivada = anterior.derivada + alfa(p.corteDerivada, dt) * ((x - anterior.valor) / dt - anterior.derivada);
  const corte = p.corteMin + p.beta * Math.abs(derivada);
  return { valor: anterior.valor + alfa(corte, dt) * (x - anterior.valor), derivada, tiempo };
}
