// Seguimiento en vivo de los QR a la vista y elección de la tarjeta enfocada. Puro.
import type { Punto, Medida } from './geometria.ts';
import { pasoEuro, type EstadoEuro } from './filtro-euro.ts';

/** Un QR en una imagen; sus `esquinas` sirven para dibujar la tarjeta en el plano de la etiqueta. */
export type Deteccion = { id: string; centro: Punto; lado: number; esquinas?: Punto[] };
/** Un QR seguido entre imágenes; `filtros` guarda el filtro de cada coordenada de sus esquinas. */
export type Seguido = Deteccion & { vistoEn: number; filtros?: EstadoEuro[] };

/** Tiempo que la tarjeta sigue visible después de perder su QR. */
export const VIDA_SEGUIDO_MS = 500;
/** Peso de la posición nueva en cada imagen: menos es más suave, más sigue más rápido. */
export const SUAVIZADO = 0.6;
/** Otro QR tiene que superar al enfocado por este factor para quitarle el enfoque (evita saltos). */
export const MARGEN_ENFOQUE = 1.3;

const interpolar = (a: number, b: number, t: number) => a + (b - a) * t;

/** Filtra cada coordenada de las esquinas para que una etiqueta quieta dé una tarjeta quieta. */
function filtrarEsquinas(anterior: Seguido | undefined, esquinas: Punto[] | undefined, ahora: number): { esquinas?: Punto[]; filtros?: EstadoEuro[] } {
  if (!esquinas) return {};
  const crudo = esquinas.flatMap((p) => [p.x, p.y]);
  const previos = anterior?.filtros && anterior.filtros.length === crudo.length ? anterior.filtros : undefined;
  const filtros = crudo.map((v, i) => pasoEuro(previos?.[i], v, ahora));
  const salida: Punto[] = [];
  for (let i = 0; i < filtros.length; i += 2) salida.push({ x: filtros[i].valor, y: filtros[i + 1].valor });
  return { esquinas: salida, filtros };
}

/** Aplica una imagen: los QR conocidos se mueven suavemente, los nuevos aparecen tal cual y los viejos caducan. */
export function actualizarSeguidos(seguidos: Map<string, Seguido>, detecciones: Deteccion[], ahora: number, alfa = SUAVIZADO): Map<string, Seguido> {
  const siguiente = new Map<string, Seguido>();
  for (const d of detecciones) {
    const previo = seguidos.get(d.id);
    siguiente.set(d.id, previo
      ? { id: d.id, centro: { x: interpolar(previo.centro.x, d.centro.x, alfa), y: interpolar(previo.centro.y, d.centro.y, alfa) }, lado: interpolar(previo.lado, d.lado, alfa), ...filtrarEsquinas(previo, d.esquinas, ahora), vistoEn: ahora }
      : { ...d, ...filtrarEsquinas(undefined, d.esquinas, ahora), vistoEn: ahora });
  }
  for (const [id, s] of seguidos) if (!siguiente.has(id) && ahora - s.vistoEn <= VIDA_SEGUIDO_MS) siguiente.set(id, s);
  return siguiente;
}

/** Quita los QR que llevan demasiado sin verse; si no caduca ninguno devuelve el mismo mapa. */
export function caducarSeguidos(seguidos: Map<string, Seguido>, ahora: number): Map<string, Seguido> {
  const vivos = [...seguidos.values()].filter((s) => ahora - s.vistoEn <= VIDA_SEGUIDO_MS);
  return vivos.length === seguidos.size ? seguidos : new Map(vivos.map((s) => [s.id, s]));
}

/** Más grande y más cerca del centro puntúa más. */
export function puntuacionEnfoque(d: Deteccion, vista: Medida) {
  const distancia = Math.hypot(d.centro.x - vista.width / 2, d.centro.y - vista.height / 2);
  return d.lado / (1 + distancia / (Math.hypot(vista.width, vista.height) / 4));
}

/** QR cuya tarjeta se agranda; el actual conserva el enfoque salvo que otro lo supere claramente. */
export function elegirEnfoque(candidatos: Deteccion[], vista: Medida, actual: string | null): string | null {
  if (!candidatos.length) return null;
  let mejor = candidatos[0];
  for (const d of candidatos) if (puntuacionEnfoque(d, vista) > puntuacionEnfoque(mejor, vista)) mejor = d;
  const mantenido = actual ? candidatos.find((d) => d.id === actual) : undefined;
  if (mantenido && puntuacionEnfoque(mejor, vista) < puntuacionEnfoque(mantenido, vista) * MARGEN_ENFOQUE) return mantenido.id;
  return mejor.id;
}

/** Enfoque con elección manual: el QR tocado sigue grande mientras se vea; si desaparece, vuelve el automático. */
export function resolverEnfoque(candidatos: Deteccion[], vista: Medida, actual: string | null, fijado: string | null): { enfoque: string | null; fijado: string | null } {
  if (fijado && candidatos.some((d) => d.id === fijado)) return { enfoque: fijado, fijado };
  return { enfoque: elegirEnfoque(candidatos, vista, fijado ? null : actual), fijado: null };
}
