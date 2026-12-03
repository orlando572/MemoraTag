// Geometry of the augmented view: from QR corners in the photo to card positions on screen. Pure.
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

/**
 * The view is always portrait. Some devices report the photo size before applying the EXIF
 * rotation, while the QR corners come from the already rotated bitmap, so the size is made portrait too.
 */
export function portraitSize(size: Size): Size {
  return size.width > size.height ? { width: size.height, height: size.width } : size;
}

/** Maps a point of an image shown with resizeMode «cover» (centered, cropped) to view coordinates. */
export function coverToView(point: Point, image: Size, view: Size): Point {
  const scale = Math.max(view.width / image.width, view.height / image.height);
  return { x: point.x * scale + (view.width - image.width * scale) / 2, y: point.y * scale + (view.height - image.height * scale) / 2 };
}

/** Center and side length (average of the four sides) of a QR from its corners. */
export function quadOf(corners: Point[]): { center: Point; side: number } {
  const n = corners.length;
  const center = { x: corners.reduce((a, p) => a + p.x, 0) / n, y: corners.reduce((a, p) => a + p.y, 0) / n };
  let perimeter = 0;
  for (let i = 0; i < n; i++) perimeter += Math.hypot(corners[(i + 1) % n].x - corners[i].x, corners[(i + 1) % n].y - corners[i].y);
  return { center, side: perimeter / n };
}

export type Anchor = { key: string; center: Point; side: number; size?: Size };
export type Placed = Rect & { key: string; below: boolean };

const overlaps = (a: Rect, b: Rect, gap: number) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

/**
 * Places one card per QR: centered above its code (below when there is no room), kept inside the
 * view, and pushed down when it would cover a card placed before it (cards are placed top to bottom).
 * An anchor may bring its own card size (the focused card is bigger).
 */
export function layoutCards(anchors: Anchor[], card: Size, view: Size, margin = 8, gap = 6): Placed[] {
  const placed: Placed[] = [];
  for (const a of [...anchors].sort((p, q) => p.center.y - q.center.y || p.center.x - q.center.x)) {
    const size = a.size ?? card;
    const above = a.center.y - a.side / 2 - gap - size.height;
    const below = above < margin;
    const rect: Placed = {
      key: a.key,
      below,
      width: size.width,
      height: size.height,
      x: clamp(a.center.x - size.width / 2, margin, view.width - size.width - margin),
      y: below ? a.center.y + a.side / 2 + gap : above,
    };
    for (let guard = 0; guard < placed.length + 1; guard++) {
      const hit = placed.find((p) => overlaps(rect, p, gap));
      if (!hit) break;
      rect.y = hit.y + hit.height + gap;
    }
    rect.y = clamp(rect.y, margin, view.height - size.height - margin);
    placed.push(rect);
  }
  return placed;
}
