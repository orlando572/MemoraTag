// Perspectiva: lleva cada tarjeta al plano de su etiqueta QR para que parezca apoyada en ella. Puro.
// Matrices 3×3 por filas (el formato de Skia). Las funciones con 'worklet' también corren en el hilo de UI.
import type { Punto } from './geometria.ts';

export type Matriz3 = [number, number, number, number, number, number, number, number, number];

export const IDENTIDAD: Matriz3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function multiplicar(m: Matriz3, n: Matriz3): Matriz3 {
  'worklet';
  const r = new Array(9).fill(0) as Matriz3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += m[i * 3 + k] * n[k * 3 + j];
  return r;
}

export function aplicar(m: Matriz3, p: Punto): Punto & { w: number } {
  'worklet';
  const w = m[6] * p.x + m[7] * p.y + m[8];
  return { x: (m[0] * p.x + m[1] * p.y + m[2]) / w, y: (m[3] * p.x + m[4] * p.y + m[5]) / w, w };
}

export function invertir(m: Matriz3): Matriz3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}

/** Lleva el cuadrado unidad (0,0) (1,0) (1,1) (0,1) al cuadrilátero p0..p3 (Heckbert). */
export function cuadradoACuadro([p0, p1, p2, p3]: Punto[]): Matriz3 {
  'worklet';
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = det ? (dx3 * dy2 - dx2 * dy3) / det : 0;
  const h = det ? (dx1 * dy3 - dx3 * dy1) / det : 0;
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h, 1];
}

export type MedidaTarjeta = { width: number; height: number };
/** Ancho de la tarjeta en lados de QR, con un mínimo y un máximo en píxeles para que siempre se pueda leer. */
export type EscalaTarjeta = { minUnidades: number; maxUnidades: number; minPixeles: number; maxPixeles: number; debajo?: boolean };

// A un metro, un QR de 5 cm mide unos 40 px. De cerca crecen hasta su máximo: enfocada 210–235 px, pequeña 165–200 px.
export const ESCALA_ENFOCADA: EscalaTarjeta = { minUnidades: 2.4, maxUnidades: 8, minPixeles: 210, maxPixeles: 235 };
// Las pequeñas van debajo de su QR, así la enfocada (encima) nunca las tapa.
export const ESCALA_COMPACTA: EscalaTarjeta = { minUnidades: 1.7, maxUnidades: 6, minPixeles: 165, maxPixeles: 200, debajo: true };

/** Ancho de la tarjeta en lados de QR para un QR de `lado` píxeles en pantalla. */
export function unidadesTarjeta(lado: number, escala: EscalaTarjeta) {
  'worklet';
  const s = Math.max(lado, 1);
  const ajuste = Math.min(Math.max(escala.minPixeles / s, escala.minUnidades), escala.maxUnidades);
  return Math.min(ajuste, escala.maxPixeles / s);
}
/** Separación entre la etiqueta y la tarjeta, en lados de QR. */
export const UNIDADES_SEPARACION = 0.15;

/**
 * Matriz que dibuja una tarjeta plana en el plano del QR, centrada encima (o debajo con `escala.debajo`).
 * Devuelve null si la tarjeta cruzaría el horizonte de ese plano (no se puede dibujar en perspectiva).
 */
export function matrizTarjeta(esquinas: Punto[], lado: number, medida: MedidaTarjeta, escala: EscalaTarjeta): Matriz3 | null {
  const w = unidadesTarjeta(lado, escala);
  const h = (w * medida.height) / medida.width;
  const x0 = 0.5 - w / 2;
  const y0 = escala.debajo ? 1 + UNIDADES_SEPARACION : -UNIDADES_SEPARACION - h;
  // Píxeles de la tarjeta -> unidades del QR -> pantalla.
  const aUnidades: Matriz3 = [w / medida.width, 0, x0, 0, h / medida.height, y0, 0, 0, 1];
  const m = multiplicar(cuadradoACuadro(esquinas), aUnidades);
  const ws = [{ x: 0, y: 0 }, { x: medida.width, y: 0 }, { x: medida.width, y: medida.height }, { x: 0, y: medida.height }].map((p) => aplicar(m, p).w);
  if (!ws.every((x) => x > 0.08)) return null;
  return m;
}

/** Cámara de la vista previa: distancia focal y centro óptico, en píxeles de la vista. */
export type Lente = { f: number; cx: number; cy: number };
/** Focal de la cámara principal (~24 mm) sobre el lado largo de la vista previa. */
export const FOCAL_POR_LADO = 0.7;
export const lentePara = (vista: { width: number; height: number }, zoom = 1): Lente =>
  ({ f: FOCAL_POR_LADO * Math.max(vista.width, vista.height) * zoom, cx: vista.width / 2, cy: vista.height / 2 });

/** La tarjeta se levanta de la etiqueta este ángulo, como un cartelito. */
export const INCLINACION = (5 * Math.PI) / 180;
/** Altura de la bisagra sobre la etiqueta, en anchos de tarjeta (flota un poco y proyecta sombra). */
export const ELEVACION = 0.015;
/** Parte de perspectiva real (1 = toda). Con menos, el borde lejano no amplifica el temblor del QR. */
export const PERSPECTIVA = 0.5;
/** Desplazamiento de la sombra sobre la etiqueta, en anchos de tarjeta (luz desde arriba a la izquierda). */
export const DESPLAZAMIENTO_SOMBRA = { u: 0.025, v: 0.02 };

type V3 = [number, number, number];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const productoPunto = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norma = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/** Posición en 3D del plano del QR a partir de su homografía y la lente. Null si la homografía es degenerada. */
export function posePlano(H: Matriz3, lente: Lente): { r1: V3; r2: V3; fuera: V3; t: V3 } | null {
  const col = (j: number): V3 => [(H[j] - lente.cx * H[6 + j]) / lente.f, (H[3 + j] - lente.cy * H[6 + j]) / lente.f, H[6 + j]];
  const m1 = col(0), m2 = col(1), m3 = col(2);
  const n1 = norma(m1), n2 = norma(m2);
  if (n1 < 1e-9 || n2 < 1e-9) return null;
  let k = 2 / (n1 + n2);
  if (m3[2] * k < 0) k = -k;
  const r1 = m1.map((x) => x * k) as V3, r2 = m2.map((x) => x * k) as V3, t = m3.map((x) => x * k) as V3;
  const n = cruz(r1, r2);
  const nn = norma(n);
  if (nn < 1e-9) return null;
  // El lado de la etiqueta que mira a la cámara.
  const s = productoPunto(n, t) < 0 ? 1 / nn : -1 / nn;
  return { r1, r2, fuera: n.map((x) => x * s) as V3, t };
}

/**
 * La tarjeta como cartelito de pie sobre su etiqueta (encima del QR, o debajo con `escala.debajo`), levantada
 * e inclinada hacia la cámara. Devuelve sus esquinas en pantalla y las de su sombra, o null si no se puede en 3D.
 */
export function tarjetaEn3d(esquinas: Punto[], lado: number, medida: MedidaTarjeta, escala: EscalaTarjeta, lente: Lente): { tarjeta: Punto[]; sombra: Punto[] } | null {
  const pose = posePlano(cuadradoACuadro(esquinas), lente);
  if (!pose) return null;
  const w = unidadesTarjeta(lado, escala);
  const h = (w * medida.height) / medida.width;
  const x0 = 0.5 - w / 2;
  const bisagra = escala.debajo ? 1 + UNIDADES_SEPARACION : -UNIDADES_SEPARACION;
  const direccion = escala.debajo ? 1 : -1;
  const elevacion = ELEVACION * w;
  const cos = Math.cos(INCLINACION), sin = Math.sin(INCLINACION);
  // Distancia de cada esquina a la bisagra.
  const lejos = (y: number) => (escala.debajo ? y : 1 - y) * h;
  // Profundidad del centro del QR: la usa la parte de perspectiva débil.
  const profundidad = pose.t[2] + 0.5 * pose.r1[2] + 0.5 * pose.r2[2];
  if (profundidad <= 0) return null;
  const proyectar = (u: number, v: number, arriba: number): Punto | null => {
    const X = [0, 1, 2].map((i) => pose.t[i] + u * pose.r1[i] + v * pose.r2[i] + arriba * pose.fuera[i]);
    if (X[2] < 0.05 * Math.abs(pose.t[2])) return null;
    const z = PERSPECTIVA * X[2] + (1 - PERSPECTIVA) * profundidad;
    return { x: (lente.f * X[0]) / z + lente.cx, y: (lente.f * X[1]) / z + lente.cy };
  };
  const tarjeta: Punto[] = [], sombra: Punto[] = [];
  for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const u = x0 + x * w, d = lejos(y);
    const v = bisagra + direccion * d * cos;
    const p = proyectar(u, v, elevacion + d * sin);
    const q = proyectar(u + DESPLAZAMIENTO_SOMBRA.u * w, v + DESPLAZAMIENTO_SOMBRA.v * w, 0);
    if (!p || !q) return null;
    tarjeta.push(p);
    sombra.push(q);
  }
  return { tarjeta, sombra };
}

/** Respaldo plano: la tarjeta de frente, centrada encima (o debajo) del QR. */
export function matrizTarjetaPlana(centro: Punto, lado: number, medida: MedidaTarjeta, escala: EscalaTarjeta): Matriz3 {
  const k = (unidadesTarjeta(lado, escala) * lado) / medida.width;
  const arriba = escala.debajo ? centro.y + lado / 2 + UNIDADES_SEPARACION * lado : centro.y - lado / 2 - UNIDADES_SEPARACION * lado - medida.height * k;
  return [k, 0, centro.x - (medida.width * k) / 2, 0, k, arriba, 0, 0, 1];
}

/** Esquinas en pantalla de una tarjeta dibujada con `m`. */
export const esquinasProyectadas = (m: Matriz3, medida: MedidaTarjeta): Punto[] =>
  [{ x: 0, y: 0 }, { x: medida.width, y: 0 }, { x: medida.width, y: medida.height }, { x: 0, y: medida.height }].map((p) => { const q = aplicar(m, p); return { x: q.x, y: q.y }; });

/** Si un punto de la pantalla cae sobre la tarjeta dibujada con `m`. */
export function tocaTarjeta(m: Matriz3, medida: MedidaTarjeta, punto: Punto): boolean {
  const inversa = invertir(m);
  if (!inversa) return false;
  const p = aplicar(inversa, punto);
  return p.x >= 0 && p.x <= medida.width && p.y >= 0 && p.y <= medida.height;
}

/** Matriz que dibuja una tarjeta de `medida` sobre el cuadro de pantalla guardado en `v` desde `inicio` (8 números). */
export function matrizCuadro(v: number[], inicio: number, medida: MedidaTarjeta): Matriz3 {
  'worklet';
  const cuadro = [{ x: v[inicio], y: v[inicio + 1] }, { x: v[inicio + 2], y: v[inicio + 3] }, { x: v[inicio + 4], y: v[inicio + 5] }, { x: v[inicio + 6], y: v[inicio + 7] }];
  return multiplicar(cuadradoACuadro(cuadro), [1 / medida.width, 0, 0, 0, 1 / medida.height, 0, 0, 0, 1]);
}
