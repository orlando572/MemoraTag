// Live tracking of the QR codes in sight. Pure: frames come in, smoothed tracks go out.
import type { Point, Size } from './geometry.ts';
import { euroStep, type EuroState } from './one-euro.ts';

/** A code in one frame; `corners` (QR order) are used to draw its card in the label's plane. */
export type Detection = { id: string; center: Point; side: number; corners?: Point[] };
/** A tracked code; `filters` keeps the One Euro state of its 8 corner coordinates. */
export type Track = Detection & { lastSeen: number; filters?: EuroState[] };

/** A card stays this long after its code stops being seen. */
export const TRACK_TTL_MS = 500;
/** Weight of the new position in each frame: lower is smoother, higher follows faster. */
export const SMOOTHING = 0.6;
/** Another code must beat the focused one by this factor to take the focus (avoids flicker). */
export const FOCUS_MARGIN = 1.3;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Filters each corner coordinate with One Euro, so a still label gives a still card. */
function filterCorners(old: Track | undefined, corners: Point[] | undefined, now: number): { corners?: Point[]; filters?: EuroState[] } {
  if (!corners) return {};
  const raw = corners.flatMap((p) => [p.x, p.y]);
  const prev = old?.filters && old.filters.length === raw.length ? old.filters : undefined;
  const filters = raw.map((v, i) => euroStep(prev?.[i], v, now));
  const out: Point[] = [];
  for (let i = 0; i < filters.length; i += 2) out.push({ x: filters[i].value, y: filters[i + 1].value });
  return { corners: out, filters };
}

/** Applies one frame: known codes move smoothly towards their new place, new codes appear as seen, stale ones expire. */
export function updateTracks(tracks: Map<string, Track>, detections: Detection[], now: number, alpha = SMOOTHING): Map<string, Track> {
  const next = new Map<string, Track>();
  for (const d of detections) {
    const old = tracks.get(d.id);
    next.set(d.id, old
      ? { id: d.id, center: { x: lerp(old.center.x, d.center.x, alpha), y: lerp(old.center.y, d.center.y, alpha) }, side: lerp(old.side, d.side, alpha), ...filterCorners(old, d.corners, now), lastSeen: now }
      : { ...d, ...filterCorners(undefined, d.corners, now), lastSeen: now });
  }
  for (const [id, t] of tracks) if (!next.has(id) && now - t.lastSeen <= TRACK_TTL_MS) next.set(id, t);
  return next;
}

/** Drops tracks not seen for longer than the TTL; returns the same map when nothing expired. */
export function expireTracks(tracks: Map<string, Track>, now: number): Map<string, Track> {
  const alive = [...tracks.values()].filter((t) => now - t.lastSeen <= TRACK_TTL_MS);
  return alive.length === tracks.size ? tracks : new Map(alive.map((t) => [t.id, t]));
}

/** Bigger and closer to the center scores higher. */
export function focusScore(t: Detection, view: Size) {
  const distance = Math.hypot(t.center.x - view.width / 2, t.center.y - view.height / 2);
  return t.side / (1 + distance / (Math.hypot(view.width, view.height) / 4));
}

/** Code whose card is enlarged; the current one keeps the focus unless another clearly beats it. */
export function chooseFocus(candidates: Detection[], view: Size, current: string | null): string | null {
  if (!candidates.length) return null;
  let best = candidates[0];
  for (const t of candidates) if (focusScore(t, view) > focusScore(best, view)) best = t;
  const kept = current ? candidates.find((t) => t.id === current) : undefined;
  if (kept && focusScore(best, view) < focusScore(kept, view) * FOCUS_MARGIN) return kept.id;
  return best.id;
}

/**
 * Focus with a manual choice: the code the user tapped keeps the big card while it stays in sight;
 * once it is gone the choice is dropped and the automatic focus takes over.
 */
export function resolveFocus(candidates: Detection[], view: Size, current: string | null, pinned: string | null): { focus: string | null; pinned: string | null } {
  if (pinned && candidates.some((t) => t.id === pinned)) return { focus: pinned, pinned };
  return { focus: chooseFocus(candidates, view, pinned ? null : current), pinned: null };
}
