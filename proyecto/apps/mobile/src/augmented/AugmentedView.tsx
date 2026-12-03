import { Ionicons } from '@expo/vector-icons';
import { CameraView, scanFromURLAsync, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { Button, NavBar, Screen, type IconName } from '../ui/components';
import { haptic } from '../ui/feedback/haptics';
import { useStyles, useTheme } from '../ui/theme';
import { radius, space, type, type Palette } from '../ui/tokens';
import { createCardRequests, type CardRequests } from './card-requests';
import { cardContent, cardLabel, cardLayout, isTransientCard, memoraTagCodes, neutralText, type CardModel, type NeutralReason } from './cards';
import { barStatus } from './status';
import { CardLayer, type LayerItem } from './CardLayer';
import { coverToView, portraitSize, quadOf, type Point, type Size } from './geometry';
import { lensFor } from './homography';
import { loadCards } from './load';
import { ObjectPanel } from './ObjectPanel';
import { buildScene, encodeScene, signature, smoothScene, type ObjectCard, type SceneAnchor, type SceneItem } from './scene';
import type { Offset } from './separate';
import { stabilize, type StableState } from './stabilize';
import { expireTracks, resolveFocus, updateTracks, type Detection, type Track } from './tracking';

type Found = { id: string; corners: Point[] }; // corners in photo pixels
type Photo = { uri: string; size: Size; found: Found[] };
type Phase = 'live' | 'reading' | 'photo';
type Code = { data: string; cornerPoints?: Point[]; bounds: BarcodeScanningResult['bounds'] };
/** Event added by the expo-camera patch: every barcode of an analyzed frame, in view coordinates. */
type BarcodesFrame = { nativeEvent: { barcodes: Code[] } };

const EXPIRE_EVERY_MS = 150;
/** Time constant of the on-screen smoothing: lower follows faster, higher glides more. */
const GLIDE_MS = 70;
/** Duration of the grow/shrink animation when a card changes size. */
const GROW_MS = 240;
/** Card size from its lines: the focused card grows with the details it has. */
const sizeOf = (card: ObjectCard, big: boolean) => {
  const { width, height } = cardLayout(cardContent(card, big), big);
  return { width, height };
};
const scanEverything = () => {}; // Turns on the native analyzer; the frames arrive through onBarcodesFrame.

/** Corners of a code; falls back to its bounds when the corners are missing. */
function cornersOf(code: Code): Point[] {
  if (code.cornerPoints && code.cornerPoints.length >= 4) return code.cornerPoints;
  const { origin, size } = code.bounds;
  return [origin, { x: origin.x + size.width, y: origin.y }, { x: origin.x + size.width, y: origin.y + size.height }, { x: origin.x, y: origin.y + size.height }];
}

const foundOf = (codes: Code[]): Found[] => memoraTagCodes(codes).map(({ id, code }) => ({ id, corners: cornersOf(code) }));
const detectionOf = ({ id, corners }: Found): Detection => ({ id, ...quadOf(corners), corners });
const anchorOf = (key: string, corners: Point[]): SceneAnchor => ({ key, ...quadOf(corners), corners });

/** Axis-aligned square, for a code whose corners are unknown. */
const squareOf = ({ center: { x, y }, side }: Detection): Point[] => {
  const h = side / 2;
  return [{ x: x - h, y: y - h }, { x: x + h, y: y - h }, { x: x + h, y: y + h }, { x: x - h, y: y + h }];
};

/** Whether `p` is inside the convex quad `q`. */
function inQuad(q: Point[], p: Point) {
  let sign = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cross !== 0) { if (sign && Math.sign(cross) !== sign) return false; sign = Math.sign(cross); }
  }
  return true;
}

/**
 * Augmented view. Live: a card sits in the plane of every MemoraTag label in sight; the code closest to
 * the center gets a bigger card. Cards move apart when they would overlap. Positions are interpolated on the
 * UI thread every display frame, so they glide even though the camera analyses fewer frames.
 * «Pausa» freezes a photo. Tapping a card opens the object panel.
 */
export function AugmentedView() {
  const theme = useTheme();
  const { c } = theme;
  const s = useStyles(makeStyles);
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>('live');
  const [focused, setFocused] = useState(true);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [cards, setCards] = useState<Map<string, CardModel>>(new Map());
  const [items, setItems] = useState<SceneItem[]>([]);
  const [view, setView] = useState<Size | null>(null);
  const [selected, setSelected] = useState<ObjectCard | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [zoom2x, setZoom2x] = useState(false);
  const [torch, setTorch] = useState(false);

  const target = useSharedValue<Record<string, number[]>>({});
  const shown = useSharedValue<Record<string, number[]>>({});
  const tracks = useRef(new Map<string, Track>());
  const offsets = useRef(new Map<string, Offset>());
  const stable = useRef(new Map<string, StableState>());
  const focusId = useRef<string | null>(null);
  // Code the user tapped to enlarge; it keeps the big card while it stays in sight.
  const pinnedId = useRef<string | null>(null);
  const latest = useRef<SceneItem[]>([]);
  const signatureRef = useRef('');
  const cardsRef = useRef(cards);
  const photoRef = useRef(photo);
  const viewRef = useRef(view);
  const zoomRef = useRef(zoom2x);
  // Object whose card must be reloaded when coming back from a form or its sheet.
  const refreshOnFocus = useRef<string | null>(null);
  cardsRef.current = cards;
  photoRef.current = photo;
  viewRef.current = view;
  zoomRef.current = zoom2x;

  const live = phase === 'live' && focused && !selected;
  const liveRef = useRef(live);
  liveRef.current = live;

  // Glide: every display frame the drawn scene moves towards the latest target (UI thread).
  useFrameCallback((frame) => {
    const dt = frame.timeSincePreviousFrame ?? 16;
    const next = smoothScene(shown.value, target.value, 1 - Math.exp(-dt / GLIDE_MS), dt / GROW_MS);
    // Unchanged once settled: no new value, so the canvas is not redrawn while the phone is still.
    if (next !== shown.value) shown.value = next;
  });

  /** Recomputes the scene from the current codes; React only re-renders when the set of cards changes. */
  const recompute = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const p = photoRef.current;
    const anchors = p
      ? p.found.map((f) => anchorOf(f.id, f.corners.map((pt) => coverToView(pt, p.size, v))))
      : [...tracks.current.values()].map((t) => anchorOf(t.id, t.corners ?? squareOf(t)));
    const known = cardsRef.current;
    const candidates = anchors.filter((a) => { const card = known.get(a.key); return card && card.kind !== 'neutral'; });
    if (p) focusId.current = null;
    else {
      const next = resolveFocus(candidates.map((a) => ({ id: a.key, center: a.center, side: a.side })), v, focusId.current, pinnedId.current);
      focusId.current = next.focus;
      pinnedId.current = next.pinned;
    }
    const scene = buildScene(anchors, known, (key) => !!p || key === focusId.current, offsets.current, v, sizeOf, lensFor(v, zoomRef.current ? 2 : 1));
    offsets.current = scene.offsets;
    latest.current = scene.items;
    // Live, the drawn geometry is stabilized (filter + dead band) so a still phone gives still cards.
    if (p) { stable.current = new Map(); target.value = encodeScene(scene.items); }
    else {
      const steady = stabilize(stable.current, encodeScene(scene.items), Date.now());
      stable.current = steady.states;
      target.value = steady.scene;
    }
    const sig = signature(scene.items, known);
    if (sig !== signatureRef.current) {
      signatureRef.current = sig;
      setItems(scene.items);
    }
  }, [target]);

  // Each code is asked for once per session of the view (codes of nearby frames in one request); temporary
  // answers (no network, server error) are asked again while the code stays in sight. See card-requests.ts.
  const requests = useRef<CardRequests<CardModel> | null>(null);
  useEffect(() => {
    const r = createCardRequests(loadCards, (found) => setCards((current) => new Map([...current, ...found])), isTransientCard);
    requests.current = r;
    return () => r.stop();
  }, []);
  const request = useCallback((ids: string[]) => requests.current?.want(ids), []);

  const refresh = useCallback(async (id: string) => {
    const next = await loadCards([id]).catch(() => null);
    // A failed refresh (no network) keeps the card already shown instead of turning it into a marker.
    if (next) setCards((current) => {
      const merged = new Map(current);
      for (const [key, card] of next) if (!isTransientCard(card) || !current.has(key)) merged.set(key, card);
      return merged;
    });
  }, []);

  // New card data, a new screen size or a frozen photo change what is drawn.
  useEffect(() => { recompute(); }, [cards, view, photo, zoom2x, recompute]);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    const id = refreshOnFocus.current;
    refreshOnFocus.current = null;
    if (id) void refresh(id);
    return () => setFocused(false);
  }, [refresh]));

  const onFrame = useCallback(({ nativeEvent }: BarcodesFrame) => {
    if (!liveRef.current) return;
    const detections = foundOf(nativeEvent.barcodes ?? []).map(detectionOf);
    // The UI thread smooths the motion, so the tracks take each frame as is.
    tracks.current = updateTracks(tracks.current, detections, Date.now(), 1);
    recompute();
    request(detections.map((d) => d.id));
  }, [recompute, request]);

  // Cards linger half a second after their code is lost, even when no new frame arrives.
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      const next = expireTracks(tracks.current, Date.now());
      if (next !== tracks.current) { tracks.current = next; recompute(); }
    }, EXPIRE_EVERY_MS);
    return () => clearInterval(timer);
  }, [live, recompute]);

  async function pause() {
    if (!camera.current || phase !== 'live') return;
    setProblem(null);
    setPhase('reading');
    try {
      const picture = await camera.current.takePictureAsync({ quality: 0.8, shutterSound: false });
      const found = foundOf(await scanFromURLAsync(picture.uri, ['qr']));
      setPhoto({ uri: picture.uri, size: portraitSize({ width: picture.width, height: picture.height }), found });
      request(found.map((f) => f.id));
      if (found.length) haptic.success(); else haptic.warning();
      setPhase('photo');
    } catch {
      haptic.error();
      setProblem('No se pudo congelar la imagen');
      setPhase('live');
    }
  }

  function resume() {
    tracks.current = new Map();
    pinnedId.current = null;
    setPhoto(null);
    setPhase('live');
  }

  function closePanel(changed: boolean) {
    const key = selected?.key;
    setSelected(null);
    if (!key) return;
    // A form or the full sheet may open next: reload the card when the view is shown again.
    refreshOnFocus.current = key;
    if (changed) void refresh(key);
  }

  /**
   * A tap on a small card enlarges it (with all its details); a tap on the big card opens the object.
   * The topmost card under the finger wins (the big one is on top).
   */
  function tap(point: Point) {
    const hit = latest.current.filter((it) => it.card).sort((a, b) => Number(b.big) - Number(a.big)).find((it) => inQuad(it.corners, point));
    if (!hit?.card) return;
    haptic.tap();
    if (hit.big) { setSelected(hit.card); return; }
    pinnedId.current = hit.key;
    recompute();
  }

  const cameraReady = !!permission?.granted;
  const paused = phase === 'photo';
  const layer: LayerItem[] = items.map((it) => {
    // Card data comes from the map (it changes after saving an event even if the codes in sight do not).
    const card = cards.get(it.key);
    const objectCard = card && card.kind !== 'neutral' ? card : null;
    // Same size the scene used for the current data (it changes when a saved event adds a detail).
    return { key: it.key, card: objectCard, big: it.big, size: objectCard ? sizeOf(objectCard, it.big) : it.size, sizes: objectCard ? { small: sizeOf(objectCard, false), big: sizeOf(objectCard, true) } : null, neutral: card?.kind === 'neutral', neutralText: card?.kind === 'neutral' ? neutralText(card.reason) : null };
  });
  const neutral: Partial<Record<NeutralReason, number>> = {};
  let objects = 0;
  for (const it of items) {
    const card = cards.get(it.key);
    if (card?.kind === 'neutral') neutral[card.reason] = (neutral[card.reason] ?? 0) + 1;
    else if (card) objects++;
  }
  const status = barStatus({ paused, objects, neutral, problem });
  const statusColor = status.tone === 'info' ? c.scannerAccent : c.onScanner;

  // Bottom edge too: the bar with «Pausa» / «Seguir en vivo» must stay above Android's navigation buttons.
  return <Screen dark edges={['top', 'bottom']}>
    <NavBar title="Vista aumentada" onDark right={!paused && cameraReady ? <View style={s.controls}>
      <Control icon={torch ? 'flashlight' : 'flashlight-outline'} label={torch ? 'Apagar la linterna' : 'Encender la linterna'} active={torch} onPress={() => setTorch((v) => !v)} />
      <Control text={zoom2x ? '2×' : '1×'} label={zoom2x ? 'Zoom 2×. Toca para volver a 1×' : 'Zoom 1×. Toca para acercar a 2×'} active={zoom2x} onPress={() => setZoom2x((v) => !v)} />
    </View> : undefined} />
    <View style={s.stage} onLayout={(e) => setView({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {cameraReady && <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" active={focused && !paused}
        zoom={zoom2x ? 2 : 0} enableTorch={torch && !paused}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={scanEverything} {...({ onBarcodesFrame: onFrame } as object)} />}
      {photo && <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />}
      {!cameraReady && <View style={s.placeholder}><Ionicons name="camera-outline" color={c.onScanner} size={40} /><Text style={s.text}>Para la vista aumentada, MemoraTag necesita usar la cámara.</Text></View>}

      <CardLayer scene={shown} items={layer} c={c} objectTone={theme.object} />

      {/* Screen readers: one element per code. Touches go to the layer above, which picks the card under the finger. */}
      {items.map((it) => {
        const card = cards.get(it.key);
        if (!card) return null;
        const pts = it.card ? it.corners : it.qr;
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        const box = { position: 'absolute' as const, left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
        const objectCard = it.card;
        return objectCard
          ? <Pressable key={`a-${it.key}`} accessibilityRole="button" accessibilityLabel={cardLabel(card)} accessibilityHint="Abre el panel del objeto" onPress={() => setSelected(objectCard)} style={box} />
          : <View key={`a-${it.key}`} accessible accessibilityLabel={cardLabel(card)} style={box} />;
      })}
      {items.some((it) => it.card) && <Pressable importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill} onPress={(e) => tap({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY })} />}

      {phase === 'reading' && <View style={s.reading}><ActivityIndicator color={c.onScanner} size="large" /><Text accessibilityLiveRegion="polite" style={s.text}>Congelando la imagen…</Text></View>}
    </View>

    <View style={s.bar}>
      {cameraReady && <View style={s.status} accessible accessibilityLiveRegion={status.tone === 'error' ? 'assertive' : 'polite'} accessibilityLabel={`${status.title}. ${status.hint}`}>
        <View style={[s.statusIcon, status.tone !== 'info' && s.statusIconAlert]}><Ionicons name={status.icon} size={22} color={statusColor} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.statusTitle} numberOfLines={1}>{status.title}</Text>
          <Text style={s.statusHint} numberOfLines={1}>{status.hint}</Text>
        </View>
      </View>}
      {!cameraReady ? <Button label={permission && !permission.canAskAgain ? 'Abrir ajustes del teléfono' : 'Permitir la cámara'} icon="camera-outline" onPress={() => { if (permission && !permission.canAskAgain) void Linking.openSettings(); else void requestPermission(); }} />
        : paused ? <Button label="Seguir en vivo" icon="play" variant="secondary" onPress={resume} />
        : <Button label="Pausa" icon="pause" variant="secondary" disabled={phase !== 'live'} onPress={() => void pause()} accessibilityHint="Congela la imagen para elegir un objeto con calma" />}
    </View>

    {selected && <ObjectPanel card={selected} onClose={closePanel} />}
  </Screen>;
}

function Control({ icon, text, label, active, onPress }: { icon?: IconName; text?: string; label: string; active: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const s = useStyles(makeStyles);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={() => { haptic.tap(); onPress(); }}
    style={({ pressed }) => [s.control, active && { backgroundColor: c.onScanner }, pressed && { opacity: 0.75 }]}>
    {icon ? <Ionicons name={icon} size={20} color={active ? c.scanner : c.onScanner} /> : <Text style={[s.controlText, active && { color: c.scanner }]}>{text}</Text>}
  </Pressable>;
}

const makeStyles = (c: Palette) => ({
  controls: { flexDirection: 'row', gap: space.sm },
  control: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: c.onScanner, alignItems: 'center', justifyContent: 'center' },
  controlText: { ...type.label, color: c.onScanner },
  stage: { flex: 1, overflow: 'hidden', backgroundColor: c.scanner },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxxl, gap: space.lg },
  text: { ...type.body, color: c.onScanner, textAlign: 'center' },
  reading: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.scannerScrim, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  bar: { paddingHorizontal: space.xl, paddingVertical: space.lg, gap: space.md, alignItems: 'stretch' },
  // Fixed height (title + one hint line) so the button below never jumps when the message changes.
  status: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  statusIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(143,168,255,0.16)' },
  statusIconAlert: { backgroundColor: 'rgba(255,255,255,0.14)' },
  statusTitle: { ...type.label, color: c.onScanner },
  statusHint: { ...type.secondary, color: c.scannerMuted },
} as const);
