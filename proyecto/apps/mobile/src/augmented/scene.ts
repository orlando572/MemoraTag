// What is drawn in each frame: QR outlines, cards in the plane of their labels (separated so they never
// cover each other) and guide lines to cards that had to move. Pure; `smoothScene` also runs on the UI thread.
import type { CardModel } from './cards.ts';
import type { Point, Size } from './geometry.ts';
import { cardIn3d, cardMatrix, COMPACT_SCALE, flatCardMatrix, FOCUSED_SCALE, projectedCorners, type CardSize, type Lens } from './homography.ts';
import { placeCards, separate, type Offset } from './separate.ts';

export type SceneAnchor = { key: string; corners: Point[]; center: Point; side: number };
export type ObjectCard = Exclude<CardModel, { kind: 'neutral' }>;
export type SceneItem = {
  key: string;
  qr: Point[];
  center: Point;
  /** Object card (null for neutral markers or codes still loading). */
  card: ObjectCard | null;
  big: boolean;
  size: CardSize;
  corners: Point[];
  /** Shadow of the card on its label (3D cards only). */
  shadow: Point[] | null;
  line: [Point, Point] | null;
};

/** Distance (px) a card must move away from its label before a guide line is drawn. */
const LINE_FROM = 6;

const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const edgeMids = (q: Point[]) => q.map((p, i) => mid(p, q[(i + 1) % q.length]));

/** The closest pair of edge midpoints of the code and its card: where the guide line goes, whatever the side. */
function nearestMidpoints(code: Point[], card: Point[]): [Point, Point] {
  let best: [Point, Point] = [code[0], card[0]], d = Infinity;
  for (const p of edgeMids(code)) for (const q of edgeMids(card)) {
    const e = Math.hypot(p.x - q.x, p.y - q.y);
    if (e < d) { d = e; best = [p, q]; }
  }
  return best;
}

export function buildScene(
  anchors: SceneAnchor[], cards: Map<string, CardModel>, isBig: (key: string) => boolean,
  previous: Map<string, Offset>, view: Size, sizeOf: (card: ObjectCard, big: boolean) => CardSize, lens?: Lens,
): { items: SceneItem[]; offsets: Map<string, Offset> } {
  const drafts = anchors.map((a) => {
    const found = cards.get(a.key);
    const card = found && found.kind !== 'neutral' ? found : null;
    const big = !!card && isBig(a.key);
    const size = card ? sizeOf(card, big) : { width: 0, height: 0 };
    const scale = big ? FOCUSED_SCALE : COMPACT_SCALE;
    // With a lens the card stands on its label in 3D; otherwise (or when that fails) it lies in the label's plane.
    const solid = card && lens ? cardIn3d(a.corners, a.side, size, scale, lens) : null;
    const corners = !card ? [] : solid ? solid.card : projectedCorners(cardMatrix(a.corners, a.side, size, scale) ?? flatCardMatrix(a.center, a.side, size, scale), size);
    return { a, card, big, size, corners, shadow: solid?.shadow ?? null, below: !!scale.below };
  });
  const boxes = drafts.filter((d) => d.card).map((d) => {
    const xs = d.corners.map((p) => p.x), ys = d.corners.map((p) => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { id: d.a.key, x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y, fixed: d.big };
  });
  // Codes are fixed obstacles: a card must never hide a label (the camera would lose it).
  const obstacles = anchors.map((a) => {
    const xs = a.corners.map((p) => p.x), ys = a.corners.map((p) => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { id: `qr:${a.key}`, x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y, fixed: true };
  });
  // First each small card picks the freest spot around its code; then whatever still overlaps is pushed apart.
  const codes = new Map(obstacles.map((o) => [o.id.slice(3), o]));
  const belowOf = new Map(drafts.map((d) => [d.a.key, d.below]));
  const spots = placeCards(boxes, codes, (id) => !!belowOf.get(id), previous, view);
  const moved0 = boxes.map((b) => { const o = spots.get(b.id)!; return { ...b, x: b.x + o.dx, y: b.y + o.dy }; });
  const rest = new Map([...previous].map(([id, o]) => [id, { dx: o.rx ?? 0, dy: o.ry ?? 0 }]));
  const pushed = separate([...obstacles, ...moved0], rest, view);
  const offsets = new Map<string, Offset>();
  for (const b of boxes) {
    const spot = spots.get(b.id)!, push = pushed.get(b.id)!;
    offsets.set(b.id, b.fixed ? { dx: 0, dy: 0 } : { dx: spot.dx + push.dx, dy: spot.dy + push.dy, slot: spot.slot, rx: push.dx, ry: push.dy });
  }
  const items = drafts.map(({ a, card, big, size, corners, shadow }): SceneItem => {
    const o = offsets.get(a.key) ?? { dx: 0, dy: 0 };
    const moved = corners.map((p) => ({ x: p.x + o.dx, y: p.y + o.dy }));
    const shade = shadow ? shadow.map((p) => ({ x: p.x + o.dx, y: p.y + o.dy })) : null;
    // A card away from its label gets a line between the nearest edge midpoints of the two.
    const line: [Point, Point] | null = card && Math.hypot(o.dx, o.dy) > LINE_FROM ? nearestMidpoints(a.corners, moved) : null;
    return { key: a.key, qr: a.corners, center: a.center, card, big, size, corners: moved, shadow: shade, line };
  });
  return { items, offsets };
}

/**
 * Only what React needs to re-render: which codes are in sight, which card is big and which data is loaded.
 * Sorted: ML Kit returns the codes of each frame in any order, and a new order alone is not a change
 * (unsorted, it re-rendered the whole view about 12 times a second with several codes in sight).
 */
export const signature = (items: { key: string; big: boolean }[], cards: Map<string, unknown>) =>
  items.map((it) => `${it.key}:${it.big ? 1 : 0}:${cards.has(it.key) ? 1 : 0}`).sort().join('|');

/** Layout of the numbers sent to the UI thread for each code. */
export const SLOT = { qr: 0, card: 8, line: 16, shadow: 20, hasCard: 28, hasLine: 29, hasShadow: 30, big: 31, grow: 32, length: 33 } as const;

/** Flat numbers per code, so the UI thread can interpolate them every display frame. */
export function encodeScene(items: SceneItem[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const it of items) {
    const v = new Array<number>(SLOT.length).fill(0);
    it.qr.forEach((p, i) => { v[SLOT.qr + i * 2] = p.x; v[SLOT.qr + i * 2 + 1] = p.y; });
    it.corners.forEach((p, i) => { v[SLOT.card + i * 2] = p.x; v[SLOT.card + i * 2 + 1] = p.y; });
    if (it.line) { v[SLOT.line] = it.line[0].x; v[SLOT.line + 1] = it.line[0].y; v[SLOT.line + 2] = it.line[1].x; v[SLOT.line + 3] = it.line[1].y; }
    it.shadow?.forEach((p, i) => { v[SLOT.shadow + i * 2] = p.x; v[SLOT.shadow + i * 2 + 1] = p.y; });
    v[SLOT.hasCard] = it.card ? 1 : 0;
    v[SLOT.hasLine] = it.line ? 1 : 0;
    v[SLOT.hasShadow] = it.shadow ? 1 : 0;
    v[SLOT.big] = it.big ? 1 : 0;
    v[SLOT.grow] = 1;
    out[it.key] = v;
  }
  return out;
}

/** Below this distance (px) the drawn scene is where it should be and stops changing. */
export const SETTLED = 0.05;

/**
 * Moves the drawn scene a fraction `t` towards the target. New codes and cards that just appeared
 * snap into place; a guide line appears where its card is. Returns `prev` itself once everything has
 * arrived, so a still phone does not redraw the canvas. Runs on the UI thread every display frame.
 * Slot indices are written out (see `SLOT`): card 8–15, line 16–19, shadow 20–27, flags 28–31, grow 32.
 * `grow` goes from 0 to 1 by `step` per frame after a size change; the card layer animates with it.
 * A card that changes size (small ↔ focused) jumps to its new place with its shadow, so the new face is
 * never drawn stretched over the old corners.
 */
export function smoothScene(prev: Record<string, number[]>, target: Record<string, number[]>, t: number, step = 1): Record<string, number[]> {
  'worklet';
  const out: Record<string, number[]> = {};
  let changed = false;
  for (const key in prev) if (!(key in target)) changed = true;
  for (const key in target) {
    const tv = target[key];
    const pv = prev[key];
    if (!pv || pv.length !== tv.length) { out[key] = tv; changed = true; continue; }
    let moving = false;
    for (let i = 0; i < tv.length; i++) if (i === 32 ? pv[i] < 1 : Math.abs(tv[i] - pv[i]) > SETTLED) { moving = true; break; }
    if (!moving) { out[key] = pv; continue; }
    changed = true;
    const v = new Array<number>(tv.length);
    for (let i = 0; i < tv.length; i++) v[i] = pv[i] + (tv[i] - pv[i]) * t;
    if (pv[28] !== tv[28] || pv[31] !== tv[31]) for (let i = 8; i < 16; i++) v[i] = tv[i];
    if (pv[29] !== tv[29]) for (let i = 16; i < 20; i++) v[i] = tv[i];
    if (pv[30] !== tv[30] || pv[31] !== tv[31]) for (let i = 20; i < 28; i++) v[i] = tv[i];
    v[28] = tv[28];
    v[29] = tv[29];
    v[30] = tv[30];
    v[32] = pv[31] !== tv[31] ? 0 : Math.min(1, pv[32] + step);
    v[31] = tv[31];
    out[key] = v;
  }
  return changed ? out : prev;
}
