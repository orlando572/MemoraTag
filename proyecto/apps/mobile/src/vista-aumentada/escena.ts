// Lo que se dibuja en cada imagen: marcos de los QR, tarjetas en el plano de su etiqueta (separadas para que
// no se tapen) y líneas guía. Puro; `suavizarEscena` también corre en el hilo de UI.
import type { ModeloTarjeta, TarjetaObjeto } from './tarjetas.ts';
import type { Punto, Medida } from './geometria.ts';
import { tarjetaEn3d, matrizTarjeta, ESCALA_COMPACTA, matrizTarjetaPlana, ESCALA_ENFOCADA, esquinasProyectadas, type MedidaTarjeta, type Lente } from './homografia.ts';
import { colocarTarjetas, separar, type Desplazamiento } from './separacion.ts';

export type AnclaEscena = { clave: string; esquinas: Punto[]; centro: Punto; lado: number };
export type ElementoEscena = {
  clave: string;
  qr: Punto[];
  centro: Punto;
  /** Tarjeta del objeto (null en avisos o mientras cargan sus datos). */
  tarjeta: TarjetaObjeto | null;
  grande: boolean;
  medida: MedidaTarjeta;
  esquinas: Punto[];
  /** Sombra de la tarjeta sobre su etiqueta (solo en 3D). */
  sombra: Punto[] | null;
  linea: [Punto, Punto] | null;
};

/** Distancia (px) que debe apartarse una tarjeta de su etiqueta para dibujar la línea guía. */
const LINEA_DESDE = 6;

const medio = (a: Punto, b: Punto) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const mediosBordes = (q: Punto[]) => q.map((p, i) => medio(p, q[(i + 1) % q.length]));

/** Los puntos medios de borde más cercanos entre el QR y su tarjeta: por ahí va la línea guía. */
function mediosMasCercanos(codigo: Punto[], tarjeta: Punto[]): [Punto, Punto] {
  let mejor: [Punto, Punto] = [codigo[0], tarjeta[0]], d = Infinity;
  for (const p of mediosBordes(codigo)) for (const q of mediosBordes(tarjeta)) {
    const e = Math.hypot(p.x - q.x, p.y - q.y);
    if (e < d) { d = e; mejor = [p, q]; }
  }
  return mejor;
}

/** Calcula dónde va cada tarjeta: en 3D si hay lente (o plana), en su mejor lado y sin pisar a otras ni a ningún QR. */
export function construirEscena(
  anclas: AnclaEscena[], tarjetas: Map<string, ModeloTarjeta>, esGrande: (clave: string) => boolean,
  anteriores: Map<string, Desplazamiento>, vista: Medida, medidaDe: (t: TarjetaObjeto, grande: boolean) => MedidaTarjeta, lente?: Lente,
): { elementos: ElementoEscena[]; desplazamientos: Map<string, Desplazamiento> } {
  const borradores = anclas.map((a) => {
    const encontrada = tarjetas.get(a.clave);
    const tarjeta = encontrada && encontrada.tipo !== 'neutro' ? encontrada : null;
    const grande = !!tarjeta && esGrande(a.clave);
    const medida = tarjeta ? medidaDe(tarjeta, grande) : { width: 0, height: 0 };
    const escala = grande ? ESCALA_ENFOCADA : ESCALA_COMPACTA;
    const solida = tarjeta && lente ? tarjetaEn3d(a.esquinas, a.lado, medida, escala, lente) : null;
    const esquinas = !tarjeta ? [] : solida ? solida.tarjeta : esquinasProyectadas(matrizTarjeta(a.esquinas, a.lado, medida, escala) ?? matrizTarjetaPlana(a.centro, a.lado, medida, escala), medida);
    return { a, tarjeta, grande, medida, esquinas, sombra: solida?.sombra ?? null, debajo: !!escala.debajo };
  });
  const cajaDe = (id: string, pts: Punto[], fija: boolean) => {
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { id, x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y, fija };
  };
  const cajas = borradores.filter((b) => b.tarjeta).map((b) => cajaDe(b.a.clave, b.esquinas, b.grande));
  // Los QR son obstáculos fijos: una tarjeta nunca debe tapar una etiqueta (la cámara la perdería).
  const obstaculos = anclas.map((a) => cajaDe(`qr:${a.clave}`, a.esquinas, true));
  // Primero cada tarjeta pequeña elige su lado más libre; luego se aparta lo que aún se pise.
  const codigos = new Map(obstaculos.map((o) => [o.id.slice(3), o]));
  const debajoDe = new Map(borradores.map((b) => [b.a.clave, b.debajo]));
  const lugares = colocarTarjetas(cajas, codigos, (id) => !!debajoDe.get(id), anteriores, vista);
  const movidas = cajas.map((c) => { const d = lugares.get(c.id)!; return { ...c, x: c.x + d.dx, y: c.y + d.dy }; });
  const resto = new Map([...anteriores].map(([id, d]) => [id, { dx: d.rx ?? 0, dy: d.ry ?? 0 }]));
  const empujes = separar([...obstaculos, ...movidas], resto, vista);
  const desplazamientos = new Map<string, Desplazamiento>();
  for (const c of cajas) {
    const lugar = lugares.get(c.id)!, empuje = empujes.get(c.id)!;
    desplazamientos.set(c.id, c.fija ? { dx: 0, dy: 0 } : { dx: lugar.dx + empuje.dx, dy: lugar.dy + empuje.dy, lugar: lugar.lugar, rx: empuje.dx, ry: empuje.dy });
  }
  const elementos = borradores.map(({ a, tarjeta, grande, medida, esquinas, sombra }): ElementoEscena => {
    const d = desplazamientos.get(a.clave) ?? { dx: 0, dy: 0 };
    const movida = esquinas.map((p) => ({ x: p.x + d.dx, y: p.y + d.dy }));
    const sombraMovida = sombra ? sombra.map((p) => ({ x: p.x + d.dx, y: p.y + d.dy })) : null;
    // Si la tarjeta se apartó de su etiqueta, una línea las une.
    const linea: [Punto, Punto] | null = tarjeta && Math.hypot(d.dx, d.dy) > LINEA_DESDE ? mediosMasCercanos(a.esquinas, movida) : null;
    return { clave: a.clave, qr: a.esquinas, centro: a.centro, tarjeta, grande, medida, esquinas: movida, sombra: sombraMovida, linea };
  });
  return { elementos, desplazamientos };
}

/**
 * Lo único que obliga a React a volver a pintar: qué QR se ven, cuál es grande y cuáles tienen datos.
 * Va ordenada porque ML Kit entrega los códigos en cualquier orden, y otro orden no es un cambio.
 */
export const firma = (elementos: { clave: string; grande: boolean }[], tarjetas: Map<string, unknown>) =>
  elementos.map((e) => `${e.clave}:${e.grande ? 1 : 0}:${tarjetas.has(e.clave) ? 1 : 0}`).sort().join('|');

/** Posición de cada dato en el arreglo de números que se envía al hilo de UI por cada QR. */
export const CASILLA = { qr: 0, tarjeta: 8, linea: 16, sombra: 20, conTarjeta: 28, conLinea: 29, conSombra: 30, grande: 31, crecer: 32, largo: 33 } as const;

/** La escena como números planos, para que el hilo de UI la interpole en cada fotograma. */
export function codificarEscena(elementos: ElementoEscena[]): Record<string, number[]> {
  const salida: Record<string, number[]> = {};
  for (const e of elementos) {
    const v = new Array<number>(CASILLA.largo).fill(0);
    e.qr.forEach((p, i) => { v[CASILLA.qr + i * 2] = p.x; v[CASILLA.qr + i * 2 + 1] = p.y; });
    e.esquinas.forEach((p, i) => { v[CASILLA.tarjeta + i * 2] = p.x; v[CASILLA.tarjeta + i * 2 + 1] = p.y; });
    if (e.linea) { v[CASILLA.linea] = e.linea[0].x; v[CASILLA.linea + 1] = e.linea[0].y; v[CASILLA.linea + 2] = e.linea[1].x; v[CASILLA.linea + 3] = e.linea[1].y; }
    e.sombra?.forEach((p, i) => { v[CASILLA.sombra + i * 2] = p.x; v[CASILLA.sombra + i * 2 + 1] = p.y; });
    v[CASILLA.conTarjeta] = e.tarjeta ? 1 : 0;
    v[CASILLA.conLinea] = e.linea ? 1 : 0;
    v[CASILLA.conSombra] = e.sombra ? 1 : 0;
    v[CASILLA.grande] = e.grande ? 1 : 0;
    v[CASILLA.crecer] = 1;
    salida[e.clave] = v;
  }
  return salida;
}

/** Por debajo de esta distancia (px) la escena ya llegó y deja de cambiar. */
export const ASENTADO = 0.05;

/**
 * Acerca la escena dibujada una fracción `t` al destino, en el hilo de UI y en cada fotograma. Lo nuevo aparece
 * en su sitio; una tarjeta que cambia de tamaño salta a su sitio nuevo y `crecer` anima ese cambio de 0 a 1.
 * Devuelve el mismo objeto `previa` cuando todo llegó, así con el teléfono quieto no se redibuja.
 * Los índices van escritos a mano (ver `CASILLA`): tarjeta 8–15, línea 16–19, sombra 20–27, indicadores 28–31, crecer 32.
 */
export function suavizarEscena(previa: Record<string, number[]>, destino: Record<string, number[]>, t: number, paso = 1): Record<string, number[]> {
  'worklet';
  const salida: Record<string, number[]> = {};
  let cambio = false;
  for (const clave in previa) if (!(clave in destino)) cambio = true;
  for (const clave in destino) {
    const dv = destino[clave];
    const pv = previa[clave];
    if (!pv || pv.length !== dv.length) { salida[clave] = dv; cambio = true; continue; }
    let moviendose = false;
    for (let i = 0; i < dv.length; i++) if (i === 32 ? pv[i] < 1 : Math.abs(dv[i] - pv[i]) > ASENTADO) { moviendose = true; break; }
    if (!moviendose) { salida[clave] = pv; continue; }
    cambio = true;
    const v = new Array<number>(dv.length);
    for (let i = 0; i < dv.length; i++) v[i] = pv[i] + (dv[i] - pv[i]) * t;
    if (pv[28] !== dv[28] || pv[31] !== dv[31]) for (let i = 8; i < 16; i++) v[i] = dv[i];
    if (pv[29] !== dv[29]) for (let i = 16; i < 20; i++) v[i] = dv[i];
    if (pv[30] !== dv[30] || pv[31] !== dv[31]) for (let i = 20; i < 28; i++) v[i] = dv[i];
    v[28] = dv[28];
    v[29] = dv[29];
    v[30] = dv[30];
    v[32] = pv[31] !== dv[31] ? 0 : Math.min(1, pv[32] + paso);
    v[31] = dv[31];
    salida[clave] = v;
  }
  return cambio ? salida : previa;
}
