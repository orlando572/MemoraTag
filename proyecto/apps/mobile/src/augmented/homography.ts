// Projective mapping from a card to the plane of its QR label, so the card looks printed on the label. Pure.
// Matrices are 3×3, row-major (the layout Skia's Matrix uses): [a, b, c, d, e, f, g, h, i].
// Functions marked 'worklet' also run on the UI thread (Reanimated), where the cards are drawn.
import type { Point } from './geometry.ts';

export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function multiply(m: Mat3, n: Mat3): Mat3 {
  'worklet';
  const r = new Array(9).fill(0) as Mat3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += m[i * 3 + k] * n[k * 3 + j];
  return r;
}

export function apply(m: Mat3, p: Point): Point & { w: number } {
  'worklet';
  const w = m[6] * p.x + m[7] * p.y + m[8];
  return { x: (m[0] * p.x + m[1] * p.y + m[2]) / w, y: (m[3] * p.x + m[4] * p.y + m[5]) / w, w };
}

export function invert(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}

/** Maps the unit square (0,0) (1,0) (1,1) (0,1) to the quad q0..q3 (Heckbert). */
export function squareToQuad([p0, p1, p2, p3]: Point[]): Mat3 {
  'worklet';
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = det ? (dx3 * dy2 - dx2 * dy3) / det : 0;
  const h = det ? (dx1 * dy3 - dx3 * dy1) / det : 0;
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h, 1];
}

export type CardSize = { width: number; height: number };
/**
 * Width of the card in QR sides: at least `minUnits` and `minPixels` wide on screen, but never more than
 * `maxPixels`, so it stays about the same readable size whether the phone is near or far.
 */
export type CardScale = { minUnits: number; maxUnits: number; minPixels: number; maxPixels: number; below?: boolean };

// At about a metre a 5 cm QR is ~40 px on screen: `maxUnits` lets the cards reach `minPixels` there.
// Up close they grow with the QR only up to `maxPixels`: focused 210–235 px, small 165–200 px wide.
export const FOCUSED_SCALE: CardScale = { minUnits: 2.4, maxUnits: 8, minPixels: 210, maxPixels: 235 };
// Small cards go under their code, like the printed name, so the focused card above never hides them.
export const COMPACT_SCALE: CardScale = { minUnits: 1.7, maxUnits: 6, minPixels: 165, maxPixels: 200, below: true };

/** Card width in QR sides for a QR of `side` pixels on screen. */
export function cardUnits(side: number, scale: CardScale) {
  'worklet';
  // Self-contained on purpose: a worklet cannot call a helper declared after it (it is not hoisted).
  const s = Math.max(side, 1);
  const fit = Math.min(Math.max(scale.minPixels / s, scale.minUnits), scale.maxUnits);
  return Math.min(fit, scale.maxPixels / s);
}
/** Space between the label and the card, in QR sides. */
export const GAP_UNITS = 0.15;


/**
 * Matrix that draws a card of `size` (its own pixels, origin at its top-left corner) centered just above
 * the QR (below with `scale.below`), in the QR's plane. Corners in QR order: top-left, top-right, bottom-right, bottom-left.
 * Returns null when the card would cross the horizon of that plane (it cannot be drawn in perspective).
 */
export function cardMatrix(corners: Point[], side: number, size: CardSize, scale: CardScale): Mat3 | null {
  const units = cardUnits(side, scale);
  const w = units;
  const h = (units * size.height) / size.width;
  const x0 = 0.5 - w / 2;
  const y0 = scale.below ? 1 + GAP_UNITS : -GAP_UNITS - h;
  // Card pixels -> QR units -> screen.
  const toUnits: Mat3 = [w / size.width, 0, x0, 0, h / size.height, y0, 0, 0, 1];
  const m = multiply(squareToQuad(corners), toUnits);
  const ws = [{ x: 0, y: 0 }, { x: size.width, y: 0 }, { x: size.width, y: size.height }, { x: 0, y: size.height }].map((p) => apply(m, p).w);
  // Every corner must stay on the QR's side of the horizon (w > 0 there), not close to it.
  if (!ws.every((x) => x > 0.08)) return null;
  return m;
}

/** Pinhole camera of the preview, in view pixels: focal length and principal point (the view centre). */
export type Lens = { f: number; cx: number; cy: number };
/** Focal length of a phone's main camera (~24 mm equivalent) over the long side of a cover-fitted preview. */
export const FOCAL_PER_SIDE = 0.7;
export const lensFor = (view: { width: number; height: number }, zoom = 1): Lens =>
  ({ f: FOCAL_PER_SIDE * Math.max(view.width, view.height) * zoom, cx: view.width / 2, cy: view.height / 2 });

/** The card hinges on its edge next to the QR and rises out of the label by this angle, like a small sign. */
export const TILT = (5 * Math.PI) / 180;
/** Height of the hinge over the label, in card widths: the card floats a little and casts its shadow. */
export const LIFT = 0.015;
/**
 * Share of true perspective in the card (1 = full). The card is several times bigger than its QR, so full
 * perspective stretches its far edge and amplifies the noise of the detected corners there (it wobbles).
 * The rest is weak perspective (one depth for the whole card): it keeps the angle of the label without warping.
 */
export const PERSPECTIVE = 0.5;
/** Shadow shift on the label, in card widths (light from the upper left). */
export const SHADOW_SHIFT = { u: 0.025, v: 0.02 };

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/**
 * Pose of the QR plane from its homography (QR units -> view pixels) and the lens: a point (u, v) of the label
 * raised `h` QR sides towards the camera is t + u·r1 + v·r2 + h·out. Null when the homography is degenerate.
 */
export function planePose(H: Mat3, lens: Lens): { r1: V3; r2: V3; out: V3; t: V3 } | null {
  const col = (j: number): V3 => [(H[j] - lens.cx * H[6 + j]) / lens.f, (H[3 + j] - lens.cy * H[6 + j]) / lens.f, H[6 + j]];
  const m1 = col(0), m2 = col(1), m3 = col(2);
  const n1 = norm(m1), n2 = norm(m2);
  if (n1 < 1e-9 || n2 < 1e-9) return null;
  let k = 2 / (n1 + n2);
  if (m3[2] * k < 0) k = -k;
  const r1 = m1.map((x) => x * k) as V3, r2 = m2.map((x) => x * k) as V3, t = m3.map((x) => x * k) as V3;
  const n = cross(r1, r2);
  const nn = norm(n);
  if (nn < 1e-9) return null;
  // The side of the label that faces the camera (the camera is at the origin).
  const s = dot(n, t) < 0 ? 1 / nn : -1 / nn;
  return { r1, r2, out: n.map((x) => x * s) as V3, t };
}

/**
 * The card as a small sign standing on its label: centred on the QR, hinged on the edge next to it (above the
 * QR, or below with `scale.below`), raised by `LIFT` and tilted `TILT` towards the camera. Returns its screen
 * corners (top-left, top-right, bottom-right, bottom-left of the card) and those of its shadow on the label,
 * or null when it cannot be drawn in 3D (then the flat card is used).
 */
export function cardIn3d(corners: Point[], side: number, size: CardSize, scale: CardScale, lens: Lens): { card: Point[]; shadow: Point[] } | null {
  const pose = planePose(squareToQuad(corners), lens);
  if (!pose) return null;
  const w = cardUnits(side, scale);
  const h = (w * size.height) / size.width;
  const x0 = 0.5 - w / 2;
  const hinge = scale.below ? 1 + GAP_UNITS : -GAP_UNITS;
  const dir = scale.below ? 1 : -1;
  const lift = LIFT * w;
  const cos = Math.cos(TILT), sin = Math.sin(TILT);
  // Distance of each card corner from the hinge: top edge is far above, bottom edge far below.
  const far = (y: number) => (scale.below ? y : 1 - y) * h;
  // Depth of the QR centre: the single depth of the weak-perspective part.
  const depth = pose.t[2] + 0.5 * pose.r1[2] + 0.5 * pose.r2[2];
  if (depth <= 0) return null;
  const project = (u: number, v: number, up: number): Point | null => {
    const X = [0, 1, 2].map((i) => pose.t[i] + u * pose.r1[i] + v * pose.r2[i] + up * pose.out[i]);
    if (X[2] < 0.05 * Math.abs(pose.t[2])) return null;
    const z = PERSPECTIVE * X[2] + (1 - PERSPECTIVE) * depth;
    return { x: (lens.f * X[0]) / z + lens.cx, y: (lens.f * X[1]) / z + lens.cy };
  };
  const card: Point[] = [], shadow: Point[] = [];
  for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const u = x0 + x * w, d = far(y);
    const v = hinge + dir * d * cos;
    const p = project(u, v, lift + d * sin);
    const q = project(u + SHADOW_SHIFT.u * w, v + SHADOW_SHIFT.v * w, 0);
    if (!p || !q) return null;
    card.push(p);
    shadow.push(q);
  }
  return { card, shadow };
}

/** Flat fallback: the card centered above the QR, facing the screen. */
export function flatCardMatrix(center: Point, side: number, size: CardSize, scale: CardScale): Mat3 {
  const units = cardUnits(side, scale);
  const k = (units * side) / size.width;
  const top = scale.below ? center.y + side / 2 + GAP_UNITS * side : center.y - side / 2 - GAP_UNITS * side - size.height * k;
  return [k, 0, center.x - (size.width * k) / 2, 0, k, top, 0, 0, 1];
}

/** Screen corners of a card drawn with `m`. */
export const projectedCorners = (m: Mat3, size: CardSize): Point[] =>
  [{ x: 0, y: 0 }, { x: size.width, y: 0 }, { x: size.width, y: size.height }, { x: 0, y: size.height }].map((p) => { const q = apply(m, p); return { x: q.x, y: q.y }; });

/** Whether a screen point falls on the card drawn with `m`. */
export function hitsCard(m: Mat3, size: CardSize, point: Point): boolean {
  const inv = invert(m);
  if (!inv) return false;
  const p = apply(inv, point);
  return p.x >= 0 && p.x <= size.width && p.y >= 0 && p.y <= size.height;
}

/** Matrix that draws a card of `size` onto the screen quad `corners` (8 numbers: x0 y0 … x3 y3). */
export function quadMatrix(c: number[], offset: number, size: CardSize): Mat3 {
  'worklet';
  const quad = [{ x: c[offset], y: c[offset + 1] }, { x: c[offset + 2], y: c[offset + 3] }, { x: c[offset + 4], y: c[offset + 5] }, { x: c[offset + 6], y: c[offset + 7] }];
  return multiply(squareToQuad(quad), [1 / size.width, 0, 0, 0, 1 / size.height, 0, 0, 0, 1]);
}
