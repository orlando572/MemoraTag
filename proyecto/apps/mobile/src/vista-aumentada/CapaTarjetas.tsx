// Dibuja con Skia los marcos de los QR, las sombras, las líneas guía, los avisos y las tarjetas. Las posiciones
// vienen de `escena`, un valor compartido de Reanimated que se actualiza en el hilo de UI, sin pasar por React.
import { Ionicons } from '@expo/vector-icons';
import { Canvas, drawAsImageFromPicture, drawAsPicture, Group, Image, Path, Rect, RoundedRect, Text, useFont, usePathValue, type SkFont, type SkImage } from '@shopify/react-native-skia';
import { memo, useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import type { Theme } from '../ui/theme';
import type { Palette } from '../ui/tokens';
import { TARJETA, contenidoTarjeta, disposicionTarjeta, type TarjetaObjeto, type TonoInsignia } from './tarjetas';
import { IDENTIDAD, multiplicar, matrizCuadro, type MedidaTarjeta, type Matriz3 } from './homografia';
import { CASILLA } from './escena';

const MARGEN = TARJETA.margen;
const PASTILLA: MedidaTarjeta = { width: 120, height: 36 };
type Escena = SharedValue<Record<string, number[]>>;

/** Animación al cambiar de tamaño (crece desde 85 % o encoge desde 112 %, con un pequeño rebote). Null cuando terminó. */
function matrizRebote(v: number[], medida: MedidaTarjeta): Matriz3 | null {
  'worklet';
  const g = v[CASILLA.crecer];
  if (g === undefined || g >= 1) return null;
  const grande = v[CASILLA.grande] === 1;
  const x = g - 1;
  const suavizado = 1 + 2.4 * x * x * x + 1.4 * x * x;
  const desde = grande ? 0.85 : 1.12;
  const k = desde + (1 - desde) * suavizado;
  const px = medida.width / 2, py = grande ? medida.height : 0;
  return [k, 0, px * (1 - k), 0, k, py * (1 - k), 0, 0, 1];
}

type Medidas = { pequena: MedidaTarjeta; grande: MedidaTarjeta };
/** Compara medidas por sus números (se crean de nuevo en cada render). */
const mismasMedidas = (a: Medidas, b: Medidas) =>
  a.pequena.width === b.pequena.width && a.pequena.height === b.pequena.height && a.grande.width === b.grande.width && a.grande.height === b.grande.height;

/** Lo que React sabe de cada QR; las posiciones van en `escena` y cambian sin volver a pintar. */
export type ElementoCapa = { clave: string; tarjeta: TarjetaObjeto | null; grande: boolean; medida: MedidaTarjeta; medidas: Medidas | null; textoNeutro: string | null; neutro: boolean };
type TonoObjeto = Theme['object'];

const FRAUNCES = require('@expo-google-fonts/fraunces/600SemiBold/Fraunces_600SemiBold.ttf');
const DM_SANS = require('@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf');
const DM_SANS_FUERTE = require('@expo-google-fonts/dm-sans/600SemiBold/DMSans_600SemiBold.ttf');
const IONICONS = require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf');

/** Icono de Ionicons como texto, para que Skia dibuje los mismos iconos que el resto de la app. */
const glifo = (nombre: keyof typeof Ionicons.glyphMap) => String.fromCodePoint(Number(Ionicons.glyphMap[nombre]));

/** Fuentes de la app (Fraunces para nombres, DM Sans para el resto) e Ionicons, cargadas una vez. */
function useFuentesTarjeta() {
  const nombre = useFont(FRAUNCES, 17), nombreGrande = useFont(FRAUNCES, 20);
  const mini = useFont(DM_SANS_FUERTE, 12), fila = useFont(DM_SANS, 14), nota = useFont(DM_SANS, 13), pie = useFont(DM_SANS_FUERTE, 14);
  const icono = useFont(IONICONS, 22), iconoGrande = useFont(IONICONS, 26), iconoInsignia = useFont(IONICONS, 14), iconoFila = useFont(IONICONS, 16);
  // Un solo objeto mientras no cambien: si cambiara en cada render, todas las caras se volverían a dibujar.
  return useMemo(() => {
    const fuentes = { nombre, nombreGrande, mini, fila, nota, pie, icono, iconoGrande, iconoInsignia, iconoFila };
    return Object.values(fuentes).every(Boolean) ? (fuentes as { [K in keyof typeof fuentes]: SkFont }) : null;
  }, [nombre, nombreGrande, mini, fila, nota, pie, icono, iconoGrande, iconoInsignia, iconoFila]);
}
type Fuentes = NonNullable<ReturnType<typeof useFuentesTarjeta>>;

/** Corta el texto con «…» para que quepa en `ancho`. */
function ajustar(fuente: SkFont, texto: string, ancho: number) {
  if (fuente.measureText(texto).width <= ancho) return texto;
  let fin = texto.length;
  while (fin > 0 && fuente.measureText(`${texto.slice(0, fin)}…`).width > ancho) fin--;
  return `${texto.slice(0, fin)}…`;
}

/** Capa de Skia sobre la cámara con todo lo que se dibuja. */
export const CapaTarjetas = memo(function CapaTarjetas({ escena, elementos, c, tonoObjeto }: { escena: Escena; elementos: ElementoCapa[]; c: Palette; tonoObjeto: TonoObjeto }) {
  // Las tarjetas aparecen cuando cargan las fuentes (un momento después de abrir la vista).
  const fuentes = useFuentesTarjeta();
  // Primero las pequeñas y al final la enfocada (encima).
  const ordenados = [...elementos].sort((a, b) => Number(a.grande) - Number(b.grande));
  return <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
    {elementos.map((e) => e.tarjeta && e.medidas ? <SombraTarjeta key={`s-${e.clave}`} id={e.clave} escena={escena} medidas={e.medidas} /> : null)}
    {elementos.map((e) => <Contorno key={`qr-${e.clave}`} id={e.clave} escena={escena} color={c.scannerAccent} />)}
    {elementos.map((e) => e.tarjeta ? <LineaGuia key={`l-${e.clave}`} id={e.clave} escena={escena} color={c.onScanner} /> : null)}
    {fuentes && elementos.map((e) => e.neutro ? <Neutro key={`n-${e.clave}`} id={e.clave} escena={escena} texto={e.textoNeutro} fuente={fuentes.mini} c={c} /> : null)}
    {fuentes && ordenados.map((e) => e.tarjeta && e.medidas ? <Tarjeta key={`c-${e.clave}`} elemento={e} tarjeta={e.tarjeta} escena={escena} fuentes={fuentes} c={c} tonoObjeto={tonoObjeto} /> : null)}
  </Canvas>;
});

/** Marco del QR, construido en el hilo de UI. */
const Contorno = memo(function Contorno({ id, escena, color }: { id: string; escena: Escena; color: string }) {
  const trazo = usePathValue((b) => {
    'worklet';
    const v = escena.value[id];
    if (v) b.moveTo(v[0], v[1]).lineTo(v[2], v[3]).lineTo(v[4], v[5]).lineTo(v[6], v[7]).close();
  });
  return <Path path={trazo} style="stroke" strokeWidth={3} strokeJoin="round" color={color} />;
});

/** Línea que une una tarjeta apartada con su QR. */
const LineaGuia = memo(function LineaGuia({ id, escena, color }: { id: string; escena: Escena; color: string }) {
  const trazo = usePathValue((b) => {
    'worklet';
    const v = escena.value[id];
    if (v && v[CASILLA.conLinea]) b.moveTo(v[CASILLA.linea], v[CASILLA.linea + 1]).lineTo(v[CASILLA.linea + 2], v[CASILLA.linea + 3]);
  });
  return <Path path={trazo} style="stroke" strokeWidth={2} strokeCap="round" color={color} opacity={0.85} />;
});

/** Sombra de la tarjeta sobre la etiqueta: dos capas planas dan un borde suave sin desenfoque (que costaría más). */
const SombraTarjeta = memo(function SombraTarjeta({ id, escena, medidas }: { id: string; escena: Escena; medidas: Medidas }) {
  const { pequena, grande } = medidas;
  const medida = useDerivedValue(() => (escena.value[id]?.[CASILLA.grande] ? grande : pequena));
  const matriz = useDerivedValue<Matriz3>(() => {
    const v = escena.value[id];
    if (!v || !v[CASILLA.conSombra]) return IDENTIDAD;
    const m = matrizCuadro(v, CASILLA.sombra, medida.value);
    const rebote = matrizRebote(v, medida.value);
    return rebote ? multiplicar(m, rebote) : m;
  });
  const opacidad = useDerivedValue(() => (escena.value[id]?.[CASILLA.conSombra] ? 1 : 0));
  const extra = useDerivedValue(() => medida.value.width * 0.02);
  const inicio = useDerivedValue(() => -extra.value);
  const anchoExterior = useDerivedValue(() => medida.value.width + extra.value * 2);
  const altoExterior = useDerivedValue(() => medida.value.height + extra.value * 2);
  const radioExterior = useDerivedValue(() => 18 + extra.value);
  const ancho = useDerivedValue(() => medida.value.width);
  const alto = useDerivedValue(() => medida.value.height);
  return <Group matrix={matriz} opacity={opacidad}>
    <RoundedRect x={inicio} y={inicio} width={anchoExterior} height={altoExterior} r={radioExterior} color="rgba(0,0,0,0.12)" />
    <RoundedRect x={0} y={0} width={ancho} height={alto} r={18} color="rgba(0,0,0,0.2)" />
  </Group>;
}, (a, b) => a.id === b.id && a.escena === b.escena && mismasMedidas(a.medidas, b.medidas));

/** Aviso en forma de pastilla sobre un QR sin tarjeta (archivado, sin conexión…). */
const Neutro = memo(function Neutro({ id, escena, texto, fuente, c }: { id: string; escena: Escena; texto: string | null; fuente: SkFont; c: Palette }) {
  const ancho = texto ? PASTILLA.width : PASTILLA.height;
  const matriz = useDerivedValue<Matriz3>(() => {
    const v = escena.value[id];
    if (!v) return IDENTIDAD;
    const x = (v[0] + v[2] + v[4] + v[6]) / 4, y = (v[1] + v[3] + v[5] + v[7]) / 4;
    return [1, 0, x - ancho / 2, 0, 1, y - PASTILLA.height / 2, 0, 0, 1];
  });
  const mostrado = texto ?? '?';
  return <Group matrix={matriz}>
    <RoundedRect x={0} y={0} width={ancho} height={PASTILLA.height} r={PASTILLA.height / 2} color={c.scannerScrim} />
    <Text x={(ancho - fuente.measureText(mostrado).width) / 2} y={PASTILLA.height / 2 + 4} text={mostrado} font={fuente} color={c.onScanner} />
  </Group>;
});

/** Colores de las insignias, los mismos que el `Badge` de la app. */
function coloresInsignia(tono: TonoInsignia, c: Palette) {
  return { danger: [c.dangerSoft, c.danger], success: [c.successSoft, c.success], warning: [c.warningSoft, c.warning], neutral: [c.surfaceAlt, c.muted] }[tono];
}

/** Parte `texto` en como mucho `max` líneas de `ancho`; la última termina en «…» si sobra texto. */
function partirLineas(fuente: SkFont, texto: string, ancho: number, max: number) {
  const palabras = texto.split(/\s+/);
  const lineas: string[] = [];
  let linea = '';
  while (palabras.length && lineas.length < max) {
    const siguiente = linea ? `${linea} ${palabras[0]}` : palabras[0];
    if (fuente.measureText(siguiente).width <= ancho || !linea) { linea = siguiente; palabras.shift(); continue; }
    lineas.push(linea);
    linea = '';
  }
  if (linea && lineas.length < max) lineas.push(linea);
  if (palabras.length) lineas[lineas.length - 1] = ajustar(fuente, `${lineas[lineas.length - 1]} ${palabras.join(' ')}`, ancho);
  return lineas.map((l) => ajustar(fuente, l, ancho));
}

type Dibujo = ReturnType<typeof dibujoTarjeta>;

/**
 * La cara de cada tarjeta se dibuja una vez como imagen (en cada fotograma solo se deforma esa imagen).
 * Se generan de una en una, cada una en su propia tarea, para no bloquear la app cuando aparecen varias.
 */
let colaCaras: Promise<unknown> = Promise.resolve();
function encolarCara<T>(trabajo: () => Promise<T>): Promise<T> {
  const siguiente = colaCaras.then(() => new Promise((resolver) => setTimeout(resolver, 0))).then(trabajo);
  colaCaras = siguiente.catch(() => {});
  return siguiente;
}
/** Densidad de la imagen: las tarjetas se ven a ~0,8 de su tamaño, así basta para que se vean nítidas. */
const DENSIDAD_CARA = Math.min(PixelRatio.get() * 0.85, 2.5);

/**
 * Caras ya dibujadas, según lo que muestran (y por paleta, así un cambio de tema las vuelve a dibujar). Si la
 * cámara pierde un QR un momento, al volver la tarjeta reutiliza su imagen en vez de dibujarla otra vez.
 * Sale primero la menos usada; caben unas 12 tarjetas con sus dos caras.
 */
const MAX_CARAS_GUARDADAS = 24;
const carasGuardadas = new WeakMap<Palette, Map<string, SkImage>>();
function caraGuardada(c: Palette, clave: string) {
  const guardadas = carasGuardadas.get(c);
  const imagen = guardadas?.get(clave);
  if (guardadas && imagen) { guardadas.delete(clave); guardadas.set(clave, imagen); }
  return imagen ?? null;
}
function guardarCara(c: Palette, clave: string, imagen: SkImage) {
  let guardadas = carasGuardadas.get(c);
  if (!guardadas) { guardadas = new Map(); carasGuardadas.set(c, guardadas); }
  guardadas.delete(clave);
  guardadas.set(clave, imagen);
  // Las que salen no se liberan a mano: una tarjeta en pantalla puede seguir usándola.
  while (guardadas.size > MAX_CARAS_GUARDADAS) guardadas.delete(guardadas.keys().next().value!);
}
/** Todo lo que muestra una cara (las fuentes son siempre las mismas, así que no cuentan). */
const claveCara = (d: Dibujo, grande: boolean, medida: MedidaTarjeta) =>
  JSON.stringify([grande, medida.width, medida.height, DENSIDAD_CARA, d.nombre, d.etiqueta, d.nombreY, d.textoX, d.tono, d.insignias, d.filas, d.nota, d.glifoIcono, d.disposicion]);

/** Imagen de una cara de la tarjeta: la guardada si ya existe; si no, se dibuja en la cola. */
function useImagenCara(tarjeta: TarjetaObjeto, grande: boolean, ancho: number, alto: number, fuentes: Fuentes, c: Palette, tonoObjeto: TonoObjeto) {
  const medida = useMemo(() => ({ width: ancho, height: alto }), [ancho, alto]);
  const d = useMemo(() => dibujoTarjeta(tarjeta, grande, medida, fuentes, c, tonoObjeto), [tarjeta, grande, medida, fuentes, c, tonoObjeto]);
  const clave = useMemo(() => claveCara(d, grande, medida), [d, grande, medida]);
  // Una cara ya vista está lista desde el primer render.
  const [imagen, setImagen] = useState<SkImage | null>(() => caraGuardada(c, clave));
  useEffect(() => {
    const guardada = caraGuardada(c, clave);
    if (guardada) { setImagen(guardada); return; }
    let vigente = true;
    const k = DENSIDAD_CARA;
    encolarCara(async () => {
      if (!vigente) return null;
      const p = await drawAsPicture(<Group transform={[{ scale: k }]}><CaraTarjeta d={d} medida={medida} grande={grande} fuentes={fuentes} c={c} /></Group>, { x: 0, y: 0, width: medida.width * k, height: medida.height * k });
      return vigente ? drawAsImageFromPicture(p, { width: Math.ceil(medida.width * k), height: Math.ceil(medida.height * k) }) : null;
    }).then((img) => { if (img) guardarCara(c, clave, img); if (vigente && img) setImagen(img); }, () => {});
    return () => { vigente = false; };
  }, [d, clave, medida, grande, fuentes, c]);
  return { d, medida, imagen };
}

/**
 * Tarjeta con sus dos caras (pequeña y enfocada) preparadas de antemano; el hilo de UI elige cuál mostrar,
 * así al agrandarla cambia al instante sin esperar a React.
 */
const Tarjeta = memo(function Tarjeta({ elemento, tarjeta, escena, fuentes, c, tonoObjeto }: { elemento: ElementoCapa; tarjeta: TarjetaObjeto; escena: Escena; fuentes: Fuentes; c: Palette; tonoObjeto: TonoObjeto }) {
  const { clave } = elemento;
  const medidas = elemento.medidas!;
  const pequena = useImagenCara(tarjeta, false, medidas.pequena.width, medidas.pequena.height, fuentes, c, tonoObjeto);
  const grande = useImagenCara(tarjeta, true, medidas.grande.width, medidas.grande.height, fuentes, c, tonoObjeto);
  const medidaPequena = pequena.medida, medidaGrande = grande.medida, imagenPequena = pequena.imagen, imagenGrande = grande.imagen;
  const medida = useDerivedValue(() => (escena.value[clave]?.[CASILLA.grande] ? medidaGrande : medidaPequena));
  const matriz = useDerivedValue<Matriz3>(() => {
    const v = escena.value[clave];
    if (!v || !v[CASILLA.conTarjeta]) return IDENTIDAD;
    const m = matrizCuadro(v, CASILLA.tarjeta, medida.value);
    const rebote = matrizRebote(v, medida.value);
    return rebote ? multiplicar(m, rebote) : m;
  });
  // Solo 0 o 1: una opacidad parcial haría que Skia dibuje cada tarjeta en su propia capa en cada fotograma.
  const opacidad = useDerivedValue(() => (escena.value[clave]?.[CASILLA.conTarjeta] ? 1 : 0));
  const imagen = useDerivedValue(() => (escena.value[clave]?.[CASILLA.grande] ? imagenGrande : imagenPequena));
  const ancho = useDerivedValue(() => medida.value.width);
  const alto = useDerivedValue(() => medida.value.height);
  if (!imagenPequena || !imagenGrande) {
    // Mientras se generan las imágenes se dibuja la cara directamente.
    const cara = elemento.grande ? grande : pequena;
    return <Group matrix={matriz} opacity={opacidad}><CaraTarjeta d={cara.d} medida={cara.medida} grande={elemento.grande} fuentes={fuentes} c={c} /></Group>;
  }
  return <Group matrix={matriz} opacity={opacidad}>
    <Image image={imagen} x={0} y={0} width={ancho} height={alto} fit="fill" sampling={{ B: 1 / 3, C: 1 / 3 }} />
  </Group>;
}, (a, b) => a.elemento.clave === b.elemento.clave && a.elemento.grande === b.elemento.grande && mismasMedidas(a.elemento.medidas!, b.elemento.medidas!)
  && a.tarjeta === b.tarjeta && a.escena === b.escena && a.fuentes === b.fuentes && a.c === b.c && a.tonoObjeto === b.tonoObjeto);

/** Todo lo que necesita la cara de una tarjeta, medido una vez. */
function dibujoTarjeta(tarjeta: TarjetaObjeto, grande: boolean, medida: MedidaTarjeta, fuentes: Fuentes, c: Palette, tonoObjeto: TonoObjeto) {
  const contenido = contenidoTarjeta(tarjeta, grande);
  const disposicion = disposicionTarjeta(contenido, grande);
  const interior = medida.width - MARGEN * 2;
  const tono = tonoObjeto(contenido.color);
  const textoX = MARGEN + disposicion.icono + 12;
  const anchoTexto = medida.width - textoX - MARGEN;
  const fuenteNombre = grande ? fuentes.nombreGrande : fuentes.nombre;
  // Cabecera: etiqueta opcional encima del nombre, centrados con el icono.
  const nombreY = contenido.etiqueta ? MARGEN + disposicion.icono / 2 + 16 : MARGEN + disposicion.icono / 2 + fuenteNombre.getSize() * 0.36;
  // Insignias de izquierda a derecha; la que no cabe se omite.
  let x = MARGEN;
  const insignias = contenido.insignias.flatMap((ins) => {
    const ancho = 10 + fuentes.iconoInsignia.getSize() + 5 + fuentes.mini.measureText(ins.texto).width + 10;
    if (x + ancho > medida.width - MARGEN) return [];
    const [fondo, frente] = coloresInsignia(ins.tono, c);
    const colocada = { x, ancho, fondo, frente, icono: glifo(ins.icono), texto: ins.texto };
    x += ancho + 6;
    return [colocada];
  });
  const filas = contenido.filas.map((fila, i) => ({ y: disposicion.filasY + i * TARJETA.fila, icono: glifo(fila.icono), colorIcono: fila.tono === 'warning' ? c.warning : c.muted, texto: ajustar(fuentes.fila, fila.texto, interior - 24) }));
  const nota = contenido.nota ? partirLineas(fuentes.nota, contenido.nota, interior, disposicion.lineasNota) : [];
  return { contenido, disposicion, tono, textoX, fuenteNombre, nombreY, nombre: ajustar(fuenteNombre, contenido.nombre, anchoTexto), etiqueta: contenido.etiqueta ? ajustar(fuentes.mini, contenido.etiqueta, anchoTexto) : null, insignias, filas, nota, glifoIcono: glifo(contenido.icono) };
}

/** La cara de una tarjeta en sus propios píxeles (origen en su esquina superior izquierda). */
function CaraTarjeta({ d, medida, grande, fuentes, c }: { d: Dibujo; medida: MedidaTarjeta; grande: boolean; fuentes: Fuentes; c: Palette }) {
  const { disposicion: dp } = d;
  const fuenteIcono = grande ? fuentes.iconoGrande : fuentes.icono;
  const anchoAbrir = fuentes.pie.measureText('Abrir').width;
  return <Group>
    <RoundedRect x={0} y={0} width={medida.width} height={medida.height} r={18} color={c.surface} />
    {/* La enfocada lleva un borde de color más grueso; las pequeñas, una línea fina. */}
    <RoundedRect x={0} y={0} width={medida.width} height={medida.height} r={18} style="stroke" strokeWidth={grande ? 2.5 : 1} color={grande ? c.primary : c.line} />

    <RoundedRect x={MARGEN} y={MARGEN} width={dp.icono} height={dp.icono} r={dp.icono * 0.28} color={d.tono.bg} />
    <Text x={MARGEN + (dp.icono - fuenteIcono.measureText(d.glifoIcono).width) / 2} y={MARGEN + dp.icono / 2 + fuenteIcono.getSize() / 2} text={d.glifoIcono} font={fuenteIcono} color={d.tono.fg} />
    {d.etiqueta && <Text x={d.textoX} y={MARGEN + dp.icono / 2 - 6} text={d.etiqueta} font={fuentes.mini} color={c.primary} />}
    <Text x={d.textoX} y={d.nombreY} text={d.nombre} font={d.fuenteNombre} color={c.ink} />

    {dp.insigniasY !== null && d.insignias.map((ins, i) => <Group key={`insignia-${i}`}>
      <RoundedRect x={ins.x} y={dp.insigniasY!} width={ins.ancho} height={dp.altoInsignia} r={dp.altoInsignia / 2} color={ins.fondo} />
      <Text x={ins.x + 10} y={dp.insigniasY! + dp.altoInsignia / 2 + fuentes.iconoInsignia.getSize() / 2 - 1} text={ins.icono} font={fuentes.iconoInsignia} color={ins.frente} />
      <Text x={ins.x + 10 + fuentes.iconoInsignia.getSize() + 5} y={dp.insigniasY! + dp.altoInsignia / 2 + 4} text={ins.texto} font={fuentes.mini} color={ins.frente} />
    </Group>)}

    {dp.divisorY !== null && <Rect x={MARGEN} y={dp.divisorY} width={medida.width - MARGEN * 2} height={1} color={c.line} />}
    {d.filas.map((fila, i) => <Group key={`fila-${i}`}>
      <Text x={MARGEN} y={fila.y + 17} text={fila.icono} font={fuentes.iconoFila} color={fila.colorIcono} />
      <Text x={MARGEN + 24} y={fila.y + 16} text={fila.texto} font={fuentes.fila} color={c.ink} />
    </Group>)}
    {d.nota.map((linea, i) => <Text key={`nota-${i}`} x={MARGEN} y={dp.notaY + i * TARJETA.lineaNota + 14} text={linea} font={fuentes.nota} color={c.muted} />)}

    {dp.lineaPieY !== null && <Rect x={MARGEN} y={dp.lineaPieY} width={medida.width - MARGEN * 2} height={1} color={c.line} />}
    {dp.pieY !== null && <>
      <Text x={medida.width - MARGEN - 16 - anchoAbrir} y={dp.pieY + 16} text="Abrir" font={fuentes.pie} color={c.primary} />
      <Text x={medida.width - MARGEN - 15} y={dp.pieY + 17} text={glifo('chevron-forward')} font={fuentes.iconoFila} color={c.primary} />
    </>}
  </Group>;
}
