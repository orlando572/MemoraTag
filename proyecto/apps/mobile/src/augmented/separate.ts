// Keeps the cards from covering each other: overlapping cards push each other apart. Pure.
import type { Size } from './geometry.ts';

export type Box = { id: string; x: number; y: number; width: number; height: number; fixed?: boolean };
/** Screen offset of a card. `slot` and `rx`/`ry` remember its chosen spot and the extra push between frames. */
export type Offset = { dx: number; dy: number; slot?: Slot; rx?: number; ry?: number };

export type SeparateOptions = { gap?: number; iterations?: number; decay?: number; margin?: number };

/**
 * Screen offsets that separate overlapping boxes. It starts from the previous offsets, shrunk by `decay`,
 * so cards stay put between frames and drift back to their label once there is room again.
 * Fixed boxes (the focused card) never move; two free boxes share the push.
 */
export function separate(boxes: Box[], previous: Map<string, Offset>, view: Size, { gap = 6, iterations = 40, decay = 0.9, margin = 4 }: SeparateOptions = {}): Map<string, Offset> {
  const off = new Map(boxes.map((b) => { const p = b.fixed ? undefined : previous.get(b.id); return [b.id, { dx: (p?.dx ?? 0) * decay, dy: (p?.dy ?? 0) * decay }]; }));
  const rect = (b: Box) => { const o = off.get(b.id)!; return { x: b.x + o.dx, y: b.y + o.dy, w: b.width, h: b.height }; };
  for (let it = 0; it < iterations; it++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.fixed && b.fixed) continue;
        const ra = rect(a), rb = rect(b);
        const ox = Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x) + gap;
        const oy = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y) + gap;
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        // Push along the axis that needs the smallest move, away from each other.
        const horizontal = ox < oy;
        const sign = horizontal ? (ra.x + ra.w / 2 <= rb.x + rb.w / 2 ? -1 : 1) : (ra.y + ra.h / 2 <= rb.y + rb.h / 2 ? -1 : 1);
        const amount = horizontal ? ox : oy;
        const shareA = a.fixed ? 0 : b.fixed ? 1 : 0.5;
        const oa = off.get(a.id)!, ob = off.get(b.id)!;
        if (horizontal) { oa.dx += sign * amount * shareA; ob.dx -= sign * amount * (1 - shareA); }
        else { oa.dy += sign * amount * shareA; ob.dy -= sign * amount * (1 - shareA); }
      }
    }
    // Keep pushed cards on screen on every pass, so the screen edge is part of the problem and does not
    // push a card back onto another one at the end.
    for (const b of boxes) {
      if (b.fixed) continue;
      const o = off.get(b.id)!;
      const r = rect(b);
      if (r.x < margin) o.dx += margin - r.x;
      if (r.x + r.w > view.width - margin) o.dx -= r.x + r.w - (view.width - margin);
      if (r.y < margin) o.dy += margin - r.y;
      if (r.y + r.h > view.height - margin) o.dy -= r.y + r.h - (view.height - margin);
    }
    if (!moved) break;
  }
  return off;
}

/** Where a small card sits around its QR: its usual side, the opposite side, left or right. */
export type Slot = 0 | 1 | 2 | 3;
/** Small extra cost of each spot (in card areas): the usual side is preferred, then the opposite one. */
const SLOT_COST = [0, 0.08, 0.14, 0.14];
/** Bonus (in card areas) for keeping the spot of the previous frame, so cards do not jump back and forth. */
const KEEP_BONUS = 0.25;

const overlapArea = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The four spots of `card` around `code` as offsets from where it is now (on `below` or above its code). */
export function slotOffsets(card: Box, code: Box, below: boolean, gap = 6): Offset[] {
  const side = { dy: code.y + code.height / 2 - card.height / 2 - card.y };
  const opposite = below ? code.y - gap - card.height - card.y : code.y + code.height + gap - card.y;
  return [
    { dx: 0, dy: 0 },
    { dx: 0, dy: opposite },
    { dx: code.x - gap - card.width - card.x, ...side },
    { dx: code.x + code.width + gap - card.x, ...side },
  ];
}

/**
 * Chooses a spot for each free card around its code so it covers as little as possible: other cards, any code
 * and the screen edge count against it. Fixed cards (the focused one) and every code stay where they are.
 * Two greedy passes in a stable order; a card keeps its previous spot unless another is clearly better.
 */
export function placeCards(cards: Box[], codes: Map<string, Box>, below: (id: string) => boolean, previous: Map<string, Offset>, view: Size, gap = 6): Map<string, Offset> {
  const chosen = new Map<string, Offset>();
  const placed = (b: Box): Box => { const o = chosen.get(b.id); return o ? { ...b, x: b.x + o.dx, y: b.y + o.dy } : b; };
  const free = cards.filter((b) => !b.fixed).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const b of cards) if (b.fixed) chosen.set(b.id, { dx: 0, dy: 0 });
  for (let pass = 0; pass < 2; pass++) {
    for (const b of free) {
      const code = codes.get(b.id);
      if (!code) { chosen.set(b.id, { dx: 0, dy: 0, slot: 0 }); continue; }
      const area = b.width * b.height || 1;
      const keep = previous.get(b.id)?.slot ?? 0;
      const others = cards.filter((o) => o.id !== b.id && (o.fixed || chosen.has(o.id))).map(placed);
      let best: Offset | null = null, bestCost = Infinity;
      slotOffsets(b, code, below(b.id), gap).forEach((o, i) => {
        const r = { ...b, x: b.x + o.dx, y: b.y + o.dy };
        const onScreen = overlapArea(r, { id: '', x: 0, y: 0, width: view.width, height: view.height });
        let cost = (area - onScreen) * 3 + SLOT_COST[i] * area - (i === keep ? KEEP_BONUS * area : 0);
        for (const other of others) cost += overlapArea(r, other);
        for (const c of codes.values()) cost += overlapArea(r, c) * 2;
        if (cost < bestCost) { bestCost = cost; best = { ...o, slot: i as Slot }; }
      });
      chosen.set(b.id, best!);
    }
  }
  return chosen;
}
