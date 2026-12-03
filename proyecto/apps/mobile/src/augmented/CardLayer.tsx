import { Ionicons } from '@expo/vector-icons';
import { Canvas, drawAsImageFromPicture, drawAsPicture, Group, Image, Path, Rect, RoundedRect, Text, useFont, usePathValue, type SkFont, type SkImage } from '@shopify/react-native-skia';
import { memo, useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import type { Theme } from '../ui/theme';
import type { Palette } from '../ui/tokens';
import { CARD, cardContent, cardLayout, type ChipTone } from './cards';
import { IDENTITY, multiply, quadMatrix, type CardSize, type Mat3 } from './homography';
import { SLOT, type ObjectCard } from './scene';

const PAD = CARD.pad;
const PILL: CardSize = { width: 120, height: 36 };

/**
 * Grow/shrink animation after a size change, as a matrix in card pixels (null when settled). The focused card
 * grows from 85 % and a card that goes back to small shrinks from 112 %, both with a slight overshoot, around
 * the middle of the edge next to its QR (bottom for the focused card above it, top for small cards below).
 */
function popMatrix(v: number[], size: CardSize): Mat3 | null {
  'worklet';
  const g = v[SLOT.grow];
  if (g === undefined || g >= 1) return null;
  const big = v[SLOT.big] === 1;
  const x = g - 1;
  const eased = 1 + 2.4 * x * x * x + 1.4 * x * x;
  const from = big ? 0.85 : 1.12;
  const k = from + (1 - from) * eased;
  const px = size.width / 2, py = big ? size.height : 0;
  return [k, 0, px * (1 - k), 0, k, py * (1 - k), 0, 0, 1];
}

type Sizes = { small: CardSize; big: CardSize };
/** Sizes are rebuilt on each render; only their numbers matter (so memoized cards do not re-render). */
const sameSizes = (a: Sizes, b: Sizes) =>
  a.small.width === b.small.width && a.small.height === b.small.height && a.big.width === b.big.width && a.big.height === b.big.height;

/** What React knows about each code; positions live in `scene` and change without re-rendering. */
export type LayerItem = { key: string; card: ObjectCard | null; big: boolean; size: CardSize; sizes: { small: CardSize; big: CardSize } | null; neutralText: string | null; neutral: boolean };
type ObjectTone = Theme['object'];

const FRAUNCES = require('@expo-google-fonts/fraunces/600SemiBold/Fraunces_600SemiBold.ttf');
const DM_SANS = require('@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf');
const DM_SANS_STRONG = require('@expo-google-fonts/dm-sans/600SemiBold/DMSans_600SemiBold.ttf');
const IONICONS = require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf');

/** Ionicons glyph as text, so Skia can draw the same icons as the rest of the app. */
const glyph = (name: keyof typeof Ionicons.glyphMap) => String.fromCodePoint(Number(Ionicons.glyphMap[name]));

/** The app's typefaces (Fraunces for names, DM Sans for the rest) and Ionicons, loaded once. */
function useCardFonts() {
  const name = useFont(FRAUNCES, 17), nameBig = useFont(FRAUNCES, 20);
  const mini = useFont(DM_SANS_STRONG, 12), row = useFont(DM_SANS, 14), note = useFont(DM_SANS, 13), footer = useFont(DM_SANS_STRONG, 14);
  const tileIcon = useFont(IONICONS, 22), tileIconBig = useFont(IONICONS, 26), chipIcon = useFont(IONICONS, 14), rowIcon = useFont(IONICONS, 16);
  // One object for as long as the fonts are the same: every card face depends on it, and a new object on each
  // render made all of them render their images again (the stutter when the focus moved with many codes).
  return useMemo(() => {
    const fonts = { name, nameBig, mini, row, note, footer, tileIcon, tileIconBig, chipIcon, rowIcon };
    return Object.values(fonts).every(Boolean) ? (fonts as { [K in keyof typeof fonts]: SkFont }) : null;
  }, [name, nameBig, mini, row, note, footer, tileIcon, tileIconBig, chipIcon, rowIcon]);
}
type Fonts = NonNullable<ReturnType<typeof useCardFonts>>;

/** Cuts the text with «…» so it fits in `width`. */
function fit(font: SkFont, text: string, width: number) {
  if (font.measureText(text).width <= width) return text;
  let end = text.length;
  while (end > 0 && font.measureText(`${text.slice(0, end)}…`).width > width) end--;
  return `${text.slice(0, end)}…`;
}

/**
 * Draws QR outlines, guide lines and cards with Skia. Their geometry comes from `scene`, a Reanimated
 * shared value interpolated on the UI thread every display frame, so moving cards never re-render React.
 */
export const CardLayer = memo(function CardLayer({ scene, items, c, objectTone }: { scene: SharedValue<Record<string, number[]>>; items: LayerItem[]; c: Palette; objectTone: ObjectTone }) {
  // Cards and markers appear once the fonts are loaded (a moment after the view opens).
  const fonts = useCardFonts();
  // Small cards first, the focused one last (on top).
  const ordered = [...items].sort((a, b) => Number(a.big) - Number(b.big));
  return <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
    {/* Shadows lie on the labels, under everything else. */}
    {items.map((it) => it.card && it.sizes ? <CardShadow key={`s-${it.key}`} id={it.key} scene={scene} sizes={it.sizes} /> : null)}
    {items.map((it) => <Outline key={`qr-${it.key}`} id={it.key} scene={scene} color={c.scannerAccent} />)}
    {items.map((it) => it.card ? <GuideLine key={`l-${it.key}`} id={it.key} scene={scene} color={c.onScanner} /> : null)}
    {fonts && items.map((it) => it.neutral ? <Neutral key={`n-${it.key}`} id={it.key} scene={scene} text={it.neutralText} font={fonts.mini} c={c} /> : null)}
    {fonts && ordered.map((it) => it.card && it.sizes ? <Card key={`c-${it.key}`} item={it} card={it.card} scene={scene} fonts={fonts} c={c} objectTone={objectTone} /> : null)}
  </Canvas>;
});

const Outline = memo(function Outline({ id, scene, color }: { id: string; scene: SharedValue<Record<string, number[]>>; color: string }) {
  // Built as a Skia path on the UI thread (parsing an SVG string every frame costs more).
  const path = usePathValue((b) => {
    'worklet';
    const v = scene.value[id];
    if (v) b.moveTo(v[0], v[1]).lineTo(v[2], v[3]).lineTo(v[4], v[5]).lineTo(v[6], v[7]).close();
  });
  return <Path path={path} style="stroke" strokeWidth={3} strokeJoin="round" color={color} />;
});

const GuideLine = memo(function GuideLine({ id, scene, color }: { id: string; scene: SharedValue<Record<string, number[]>>; color: string }) {
  const path = usePathValue((b) => {
    'worklet';
    const v = scene.value[id];
    if (v && v[SLOT.hasLine]) b.moveTo(v[SLOT.line], v[SLOT.line + 1]).lineTo(v[SLOT.line + 2], v[SLOT.line + 3]);
  });
  return <Path path={path} style="stroke" strokeWidth={2} strokeCap="round" color={color} opacity={0.85} />;
});

/**
 * The card's shadow on its label: what makes it look raised. Two flat layers (a wider faint one and the core)
 * give a soft edge without a blur, which would be recomputed on every frame.
 */
const CardShadow = memo(function CardShadow({ id, scene, sizes }: { id: string; scene: SharedValue<Record<string, number[]>>; sizes: { small: CardSize; big: CardSize } }) {
  const { small, big } = sizes;
  // Its size follows the card's (small or focused), read on the UI thread like the position.
  const size = useDerivedValue(() => (scene.value[id]?.[SLOT.big] ? big : small));
  const matrix = useDerivedValue<Mat3>(() => {
    const v = scene.value[id];
    if (!v || !v[SLOT.hasShadow]) return IDENTITY;
    const m = quadMatrix(v, SLOT.shadow, size.value);
    const pop = popMatrix(v, size.value);
    return pop ? multiply(m, pop) : m;
  });
  const opacity = useDerivedValue(() => (scene.value[id]?.[SLOT.hasShadow] ? 1 : 0));
  const spread = useDerivedValue(() => size.value.width * 0.02);
  const at = useDerivedValue(() => -spread.value);
  const outerW = useDerivedValue(() => size.value.width + spread.value * 2);
  const outerH = useDerivedValue(() => size.value.height + spread.value * 2);
  const outerR = useDerivedValue(() => 18 + spread.value);
  const width = useDerivedValue(() => size.value.width);
  const height = useDerivedValue(() => size.value.height);
  return <Group matrix={matrix} opacity={opacity}>
    <RoundedRect x={at} y={at} width={outerW} height={outerH} r={outerR} color="rgba(0,0,0,0.12)" />
    <RoundedRect x={0} y={0} width={width} height={height} r={18} color="rgba(0,0,0,0.2)" />
  </Group>;
}, (a, b) => a.id === b.id && a.scene === b.scene && sameSizes(a.sizes, b.sizes));

const Neutral = memo(function Neutral({ id, scene, text, font, c }: { id: string; scene: SharedValue<Record<string, number[]>>; text: string | null; font: SkFont; c: Palette }) {
  const width = text ? PILL.width : PILL.height;
  const matrix = useDerivedValue<Mat3>(() => {
    const v = scene.value[id];
    if (!v) return IDENTITY;
    const x = (v[0] + v[2] + v[4] + v[6]) / 4, y = (v[1] + v[3] + v[5] + v[7]) / 4;
    return [1, 0, x - width / 2, 0, 1, y - PILL.height / 2, 0, 0, 1];
  });
  return <Group matrix={matrix}>
    <RoundedRect x={0} y={0} width={width} height={PILL.height} r={PILL.height / 2} color={c.scannerScrim} />
    {text ? <Text x={(width - font.measureText(text).width) / 2} y={PILL.height / 2 + 4} text={text} font={font} color={c.onScanner} />
      : <Text x={(width - font.measureText('?').width) / 2} y={PILL.height / 2 + 4} text="?" font={font} color={c.onScanner} />}
  </Group>;
});

/** Pill colours of the app's Badge. */
function chipColors(tone: ChipTone, c: Palette) {
  return { danger: [c.dangerSoft, c.danger], success: [c.successSoft, c.success], warning: [c.warningSoft, c.warning], neutral: [c.surfaceAlt, c.muted] }[tone];
}

/** Splits `text` into at most `max` lines that fit `width`; the last one ends with «…» if text is left. */
function wrap(font: SkFont, text: string, width: number, max: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  while (words.length && lines.length < max) {
    const next = line ? `${line} ${words[0]}` : words[0];
    if (font.measureText(next).width <= width || !line) { line = next; words.shift(); continue; }
    lines.push(line);
    line = '';
  }
  if (line && lines.length < max) lines.push(line);
  if (words.length) lines[lines.length - 1] = fit(font, `${lines[lines.length - 1]} ${words.join(' ')}`, width);
  return lines.map((l) => fit(font, l, width));
}

type Drawn = ReturnType<typeof drawnCard>;

/**
 * The face of a card rendered once into an image at the screen's density, so each frame only maps one texture
 * (text drawn under perspective would otherwise be rebuilt as paths on every frame for every card).
 */
/**
 * Card faces are rendered one after another, each in its own task, so many cards appearing at once
 * do not block the JS thread for a long stretch.
 */
let faceQueue: Promise<unknown> = Promise.resolve();
function queueFace<T>(job: () => Promise<T>): Promise<T> {
  const next = faceQueue.then(() => new Promise((resolve) => setTimeout(resolve, 0))).then(job);
  faceQueue = next.catch(() => {});
  return next;
}
/** Image density: cards are shown at about 0.8 of their own size, so this is enough to stay sharp. */
const FACE_DENSITY = Math.min(PixelRatio.get() * 0.85, 2.5);

/**
 * Faces already rendered, by what they show (per palette, so a theme change renders them again). When the
 * camera loses a label for a moment its card unmounts; seen again, it takes its faces from here instead of
 * rendering them anew, which blocked the JS thread for 100 ms to over a second with several codes in sight.
 * Least recently used first out; about 12 cards with both faces.
 */
const FACE_CACHE_SIZE = 24;
const faceCache = new WeakMap<Palette, Map<string, SkImage>>();
function cachedFace(c: Palette, key: string) {
  const cache = faceCache.get(c);
  const image = cache?.get(key);
  if (cache && image) { cache.delete(key); cache.set(key, image); }
  return image ?? null;
}
function storeFace(c: Palette, key: string, image: SkImage) {
  let cache = faceCache.get(c);
  if (!cache) { cache = new Map(); faceCache.set(c, cache); }
  cache.delete(key);
  cache.set(key, image);
  // Evicted images are not disposed: a card on screen may still draw one; the garbage collector frees it.
  while (cache.size > FACE_CACHE_SIZE) cache.delete(cache.keys().next().value!);
}
/** Everything a face shows (the fonts are always the same files, so they are left out). */
const faceKey = (d: Drawn, big: boolean, size: CardSize) =>
  JSON.stringify([big, size.width, size.height, FACE_DENSITY, d.name, d.tag, d.nameY, d.textX, d.tone, d.chips, d.rows, d.note, d.tileGlyph, d.layout]);

function useFaceImage(card: ObjectCard, big: boolean, width: number, height: number, fonts: Fonts, c: Palette, objectTone: ObjectTone) {
  const size = useMemo(() => ({ width, height }), [width, height]);
  const d = useMemo(() => drawnCard(card, big, size, fonts, c, objectTone), [card, big, size, fonts, c, objectTone]);
  const key = useMemo(() => faceKey(d, big, size), [d, big, size]);
  // A face seen before is ready on the first render (no placeholder drawn under perspective).
  const [image, setImage] = useState<SkImage | null>(() => cachedFace(c, key));
  useEffect(() => {
    const hit = cachedFace(c, key);
    if (hit) { setImage(hit); return; }
    let alive = true;
    const k = FACE_DENSITY;
    queueFace(async () => {
      if (!alive) return null;
      const p = await drawAsPicture(<Group transform={[{ scale: k }]}><CardFace d={d} size={size} big={big} fonts={fonts} c={c} /></Group>, { x: 0, y: 0, width: size.width * k, height: size.height * k });
      return alive ? drawAsImageFromPicture(p, { width: Math.ceil(size.width * k), height: Math.ceil(size.height * k) }) : null;
    }).then((img) => { if (img) storeFace(c, key, img); if (alive && img) setImage(img); }, () => {});
    return () => { alive = false; };
  }, [d, key, size, big, fonts, c]);
  return { d, size, image };
}

/**
 * Both faces (small and focused) are prepared in advance and the UI thread picks one with the scene, so a
 * tap that enlarges a card switches at once, without waiting for React or drawing one face over the other's corners.
 */
const Card = memo(function Card({ item, card, scene, fonts, c, objectTone }: { item: LayerItem; card: ObjectCard; scene: SharedValue<Record<string, number[]>>; fonts: Fonts; c: Palette; objectTone: ObjectTone }) {
  const { key } = item;
  const sizes = item.sizes!;
  const small = useFaceImage(card, false, sizes.small.width, sizes.small.height, fonts, c, objectTone);
  const big = useFaceImage(card, true, sizes.big.width, sizes.big.height, fonts, c, objectTone);
  const smallSize = small.size, bigSize = big.size, smallImage = small.image, bigImage = big.image;
  const size = useDerivedValue(() => (scene.value[key]?.[SLOT.big] ? bigSize : smallSize));
  const matrix = useDerivedValue<Mat3>(() => {
    const v = scene.value[key];
    if (!v || !v[SLOT.hasCard]) return IDENTITY;
    const m = quadMatrix(v, SLOT.card, size.value);
    const pop = popMatrix(v, size.value);
    return pop ? multiply(m, pop) : m;
  });
  // Only 0 or 1: a partial opacity would make Skia draw each card in its own layer on every frame.
  const opacity = useDerivedValue(() => (scene.value[key]?.[SLOT.hasCard] ? 1 : 0));
  const image = useDerivedValue(() => (scene.value[key]?.[SLOT.big] ? bigImage : smallImage));
  const width = useDerivedValue(() => size.value.width);
  const height = useDerivedValue(() => size.value.height);
  if (!smallImage || !bigImage) {
    // A moment after the card appears: the drawn tree of the face React knows, until both images are ready.
    const face = item.big ? big : small;
    return <Group matrix={matrix} opacity={opacity}><CardFace d={face.d} size={face.size} big={item.big} fonts={fonts} c={c} /></Group>;
  }
  return <Group matrix={matrix} opacity={opacity}>
    <Image image={image} x={0} y={0} width={width} height={height} fit="fill" sampling={{ B: 1 / 3, C: 1 / 3 }} />
  </Group>;
}, (a, b) => a.item.key === b.item.key && a.item.big === b.item.big && sameSizes(a.item.sizes!, b.item.sizes!)
  && a.card === b.card && a.scene === b.scene && a.fonts === b.fonts && a.c === b.c && a.objectTone === b.objectTone);

/** Everything the face of a card needs, measured once. */
function drawnCard(card: ObjectCard, big: boolean, size: CardSize, fonts: Fonts, c: Palette, objectTone: ObjectTone) {
    const content = cardContent(card, big);
    const layout = cardLayout(content, big);
    const inner = size.width - PAD * 2;
    const tone = objectTone(content.color);
    const textX = PAD + layout.tile + 12;
    const textWidth = size.width - textX - PAD;
    const nameFont = big ? fonts.nameBig : fonts.name;
    // Header: optional tag above the name, centred on the tile.
    const nameY = content.tag ? PAD + layout.tile / 2 + 16 : PAD + layout.tile / 2 + nameFont.getSize() * 0.36;
    // Chips left to right; one that does not fit is left out.
    let x = PAD;
    const chips = content.chips.flatMap((chip) => {
      const iconSize = fonts.chipIcon.getSize();
      const width = 10 + iconSize + 5 + fonts.mini.measureText(chip.text).width + 10;
      if (x + width > size.width - PAD) return [];
      const [bg, fg] = chipColors(chip.tone, c);
      const placed = { x, width, bg, fg, icon: glyph(chip.icon), text: chip.text };
      x += width + 6;
      return [placed];
    });
    const rows = content.rows.map((row, i) => ({ y: layout.rowsY + i * CARD.row, icon: glyph(row.icon), iconColor: row.tone === 'warning' ? c.warning : c.muted, text: fit(fonts.row, row.text, inner - 24) }));
    const note = content.note ? wrap(fonts.note, content.note, inner, layout.noteLines) : [];
    return { content, layout, tone, textX, nameFont, nameY, name: fit(nameFont, content.name, textWidth), tag: content.tag ? fit(fonts.mini, content.tag, textWidth) : null, chips, rows, note, tileGlyph: glyph(content.icon) };
}

/** The face of a card in its own pixels (origin at its top-left corner). */
function CardFace({ d, size, big, fonts, c }: { d: Drawn; size: CardSize; big: boolean; fonts: Fonts; c: Palette }) {
  const { layout } = d;
  const tileIcon = big ? fonts.tileIconBig : fonts.tileIcon;
  const openWidth = fonts.footer.measureText('Abrir').width;
  return <Group>
    <RoundedRect x={0} y={0} width={size.width} height={size.height} r={18} color={c.surface} />
    {/* The focused card has a thicker coloured edge; small ones a thin line. */}
    <RoundedRect x={0} y={0} width={size.width} height={size.height} r={18} style="stroke" strokeWidth={big ? 2.5 : 1} color={big ? c.primary : c.line} />

    <RoundedRect x={PAD} y={PAD} width={layout.tile} height={layout.tile} r={layout.tile * 0.28} color={d.tone.bg} />
    <Text x={PAD + (layout.tile - tileIcon.measureText(d.tileGlyph).width) / 2} y={PAD + layout.tile / 2 + tileIcon.getSize() / 2} text={d.tileGlyph} font={tileIcon} color={d.tone.fg} />
    {d.tag && <Text x={d.textX} y={PAD + layout.tile / 2 - 6} text={d.tag} font={fonts.mini} color={c.primary} />}
    <Text x={d.textX} y={d.nameY} text={d.name} font={d.nameFont} color={c.ink} />

    {layout.chipsY !== null && d.chips.map((chip, i) => <Group key={`chip-${i}`}>
      <RoundedRect x={chip.x} y={layout.chipsY!} width={chip.width} height={layout.chipHeight} r={layout.chipHeight / 2} color={chip.bg} />
      <Text x={chip.x + 10} y={layout.chipsY! + layout.chipHeight / 2 + fonts.chipIcon.getSize() / 2 - 1} text={chip.icon} font={fonts.chipIcon} color={chip.fg} />
      <Text x={chip.x + 10 + fonts.chipIcon.getSize() + 5} y={layout.chipsY! + layout.chipHeight / 2 + 4} text={chip.text} font={fonts.mini} color={chip.fg} />
    </Group>)}

    {layout.dividerY !== null && <Rect x={PAD} y={layout.dividerY} width={size.width - PAD * 2} height={1} color={c.line} />}
    {d.rows.map((row, i) => <Group key={`row-${i}`}>
      <Text x={PAD} y={row.y + 17} text={row.icon} font={fonts.rowIcon} color={row.iconColor} />
      <Text x={PAD + 24} y={row.y + 16} text={row.text} font={fonts.row} color={c.ink} />
    </Group>)}
    {d.note.map((line, i) => <Text key={`note-${i}`} x={PAD} y={layout.noteY + i * CARD.noteLine + 14} text={line} font={fonts.note} color={c.muted} />)}

    {layout.footerLineY !== null && <Rect x={PAD} y={layout.footerLineY} width={size.width - PAD * 2} height={1} color={c.line} />}
    {layout.footerY !== null && <>
      <Text x={size.width - PAD - 16 - openWidth} y={layout.footerY + 16} text="Abrir" font={fonts.footer} color={c.primary} />
      <Text x={size.width - PAD - 15} y={layout.footerY + 17} text={glyph('chevron-forward')} font={fonts.rowIcon} color={c.primary} />
    </>}
  </Group>;
}
