// Último filtro de lo que se dibuja: suaviza el marco del QR, la tarjeta y la línea guía, y los deja quietos
// mientras se muevan menos que una zona muerta. Así una tarjeta grande no amplifica el temblor del QR. Puro.
import { pasoEuro, type ParametrosEuro, type EstadoEuro } from './filtro-euro.ts';
import { CASILLA } from './escena.ts';

export type EstadoEstable = { filtros: EstadoEuro[]; salida: number[] };

/** Más suave que el filtro de las esquinas: solo queda el temblor amplificado. */
export const EURO_ESTABLE: ParametrosEuro = { corteMin: 0.6, beta: 0.02, corteDerivada: 1 };
/** Por debajo de este movimiento (px) un punto no se mueve. */
export const ZONA_MUERTA = 1.2;

/** Posiciones (índice de x) de cada figura: marco, tarjeta, línea y sombra. Cada figura se mueve entera. */
const FIGURAS = [[0, 2, 4, 6], [8, 10, 12, 14], [16, 18], [20, 22, 24, 26]];

export function estabilizar(
  estados: Map<string, EstadoEstable>, escena: Record<string, number[]>, ahora: number,
  parametros: ParametrosEuro = EURO_ESTABLE, zonaMuerta = ZONA_MUERTA,
): { escena: Record<string, number[]>; estados: Map<string, EstadoEstable> } {
  const siguientes = new Map<string, EstadoEstable>();
  const salida: Record<string, number[]> = {};
  for (const clave in escena) {
    const v = escena[clave];
    let previo = estados.get(clave);
    // Si la tarjeta aparece, desaparece o cambia de tamaño, el filtro empieza de cero (no se desliza desde 0,0).
    if (previo && (previo.salida[CASILLA.conTarjeta] !== v[CASILLA.conTarjeta] || previo.salida[CASILLA.conLinea] !== v[CASILLA.conLinea] || previo.salida[CASILLA.conSombra] !== v[CASILLA.conSombra] || previo.salida[CASILLA.grande] !== v[CASILLA.grande])) previo = undefined;
    const filtros: EstadoEuro[] = [];
    const resultado = v.slice();
    for (const figura of FIGURAS) {
      for (const i of figura) {
        filtros[i] = pasoEuro(previo?.filtros[i], v[i], ahora, parametros);
        filtros[i + 1] = pasoEuro(previo?.filtros[i + 1], v[i + 1], ahora, parametros);
      }
      // La figura se queda quieta mientras ninguno de sus puntos supere la zona muerta.
      const quieta = !!previo && figura.every((i) => Math.hypot(filtros[i].valor - previo!.salida[i], filtros[i + 1].valor - previo!.salida[i + 1]) < zonaMuerta);
      for (const i of figura) {
        resultado[i] = quieta ? previo!.salida[i] : filtros[i].valor;
        resultado[i + 1] = quieta ? previo!.salida[i + 1] : filtros[i + 1].valor;
      }
    }
    siguientes.set(clave, { filtros, salida: resultado });
    salida[clave] = resultado;
  }
  return { escena: salida, estados: siguientes };
}
