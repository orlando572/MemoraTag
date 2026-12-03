// Pantalla de la vista aumentada. En vivo, cada etiqueta MemoraTag a la vista lleva una tarjeta en su plano y la
// más cercana al centro se agranda. Las posiciones se interpolan en el hilo de UI en cada fotograma, así se deslizan
// aunque la cámara analice menos imágenes. «Pausa» congela una foto; tocar una tarjeta abre el panel del objeto.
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
import { crearPeticionesTarjetas, type PeticionesTarjetas } from './peticiones';
import { contenidoTarjeta, etiquetaTarjeta, disposicionTarjeta, esTarjetaProvisional, codigosMemoraTag, textoNeutro, type ModeloTarjeta, type MotivoNeutro, type TarjetaObjeto } from './tarjetas';
import { estadoBarra } from './estado';
import { CapaTarjetas, type ElementoCapa } from './CapaTarjetas';
import { fotoAPantalla, medidaVertical, cuadroDe, type Punto, type Medida } from './geometria';
import { lentePara } from './homografia';
import { cargarTarjetas } from './carga';
import { PanelObjeto } from './PanelObjeto';
import { construirEscena, codificarEscena, firma, suavizarEscena, type AnclaEscena, type ElementoEscena } from './escena';
import type { Desplazamiento } from './separacion';
import { estabilizar, type EstadoEstable } from './estabilizador';
import { caducarSeguidos, resolverEnfoque, actualizarSeguidos, type Deteccion, type Seguido } from './seguimiento';

type Encontrado = { id: string; esquinas: Punto[] }; // esquinas en píxeles de la foto
type Foto = { uri: string; medida: Medida; encontrados: Encontrado[] };
type Fase = 'vivo' | 'leyendo' | 'foto';
/** Un código tal como lo entrega expo-camera (campos en inglés de la librería). */
type Codigo = { data: string; cornerPoints?: Punto[]; bounds: BarcodeScanningResult['bounds'] };
/** Evento que añade el parche de expo-camera: todos los códigos de una imagen analizada. */
type CodigosImagen = { nativeEvent: { barcodes: Codigo[] } };

const CADUCAR_CADA_MS = 150;
/** Constante de tiempo del deslizamiento: menos sigue más rápido, más se desliza más. */
const DESLIZAR_MS = 70;
/** Duración de la animación al cambiar de tamaño. */
const CRECER_MS = 240;
/** Medida de la tarjeta según sus líneas: la enfocada crece con los datos que tiene. */
const medidaDe = (t: TarjetaObjeto, grande: boolean) => {
  const { width, height } = disposicionTarjeta(contenidoTarjeta(t, grande), grande);
  return { width, height };
};
const leerTodo = () => {}; // Enciende el analizador nativo; las imágenes llegan por onBarcodesFrame.

/** Esquinas de un código; si faltan, las de su rectángulo. */
function esquinasDe(codigo: Codigo): Punto[] {
  if (codigo.cornerPoints && codigo.cornerPoints.length >= 4) return codigo.cornerPoints;
  const { origin, size } = codigo.bounds;
  return [origin, { x: origin.x + size.width, y: origin.y }, { x: origin.x + size.width, y: origin.y + size.height }, { x: origin.x, y: origin.y + size.height }];
}

const encontradosDe = (codigos: Codigo[]): Encontrado[] => codigosMemoraTag(codigos).map(({ id, codigo }) => ({ id, esquinas: esquinasDe(codigo) }));
const deteccionDe = ({ id, esquinas }: Encontrado): Deteccion => ({ id, ...cuadroDe(esquinas), esquinas });
const anclaDe = (clave: string, esquinas: Punto[]): AnclaEscena => ({ clave, ...cuadroDe(esquinas), esquinas });

/** Cuadrado recto para un código sin esquinas conocidas. */
const cuadradoDe = ({ centro: { x, y }, lado }: Deteccion): Punto[] => {
  const h = lado / 2;
  return [{ x: x - h, y: y - h }, { x: x + h, y: y - h }, { x: x + h, y: y + h }, { x: x - h, y: y + h }];
};

/** Si `p` está dentro del cuadrilátero convexo `q`. */
function dentroDe(q: Punto[], p: Punto) {
  let signo = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    const cruz = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cruz !== 0) { if (signo && Math.sign(cruz) !== signo) return false; signo = Math.sign(cruz); }
  }
  return true;
}

export function VistaAumentada() {
  const tema = useTheme();
  const { c } = tema;
  const s = useStyles(crearEstilos);
  const camara = useRef<CameraView>(null);
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [fase, setFase] = useState<Fase>('vivo');
  const [enFoco, setEnFoco] = useState(true);
  const [foto, setFoto] = useState<Foto | null>(null);
  const [tarjetas, setTarjetas] = useState<Map<string, ModeloTarjeta>>(new Map());
  const [elementos, setElementos] = useState<ElementoEscena[]>([]);
  const [vista, setVista] = useState<Medida | null>(null);
  const [elegida, setElegida] = useState<TarjetaObjeto | null>(null);
  const [problema, setProblema] = useState<string | null>(null);
  const [zoom2x, setZoom2x] = useState(false);
  const [linterna, setLinterna] = useState(false);

  // Escena destino (la calcula JS) y escena dibujada (se desliza hacia el destino en el hilo de UI).
  const destino = useSharedValue<Record<string, number[]>>({});
  const mostrada = useSharedValue<Record<string, number[]>>({});
  const seguidos = useRef(new Map<string, Seguido>());
  const desplazamientos = useRef(new Map<string, Desplazamiento>());
  const estables = useRef(new Map<string, EstadoEstable>());
  const idEnfocado = useRef<string | null>(null);
  // QR que el usuario tocó para agrandar; sigue grande mientras se vea.
  const idFijado = useRef<string | null>(null);
  const ultimos = useRef<ElementoEscena[]>([]);
  const firmaRef = useRef('');
  const tarjetasRef = useRef(tarjetas);
  const fotoRef = useRef(foto);
  const vistaRef = useRef(vista);
  const zoomRef = useRef(zoom2x);
  // Objeto cuya tarjeta se recarga al volver de un formulario o de su ficha.
  const recargarAlVolver = useRef<string | null>(null);
  tarjetasRef.current = tarjetas;
  fotoRef.current = foto;
  vistaRef.current = vista;
  zoomRef.current = zoom2x;

  const enVivo = fase === 'vivo' && enFoco && !elegida;
  const enVivoRef = useRef(enVivo);
  enVivoRef.current = enVivo;

  // En cada fotograma la escena dibujada se acerca al destino (hilo de UI).
  useFrameCallback((cuadro) => {
    const dt = cuadro.timeSincePreviousFrame ?? 16;
    const siguiente = suavizarEscena(mostrada.value, destino.value, 1 - Math.exp(-dt / DESLIZAR_MS), dt / CRECER_MS);
    // Si ya llegó no hay valor nuevo, así con el teléfono quieto no se redibuja.
    if (siguiente !== mostrada.value) mostrada.value = siguiente;
  });

  /** Recalcula la escena con los códigos actuales; React solo vuelve a pintar si cambia la firma. */
  const recalcular = useCallback(() => {
    const v = vistaRef.current;
    if (!v) return;
    const f = fotoRef.current;
    const anclas = f
      ? f.encontrados.map((e) => anclaDe(e.id, e.esquinas.map((p) => fotoAPantalla(p, f.medida, v))))
      : [...seguidos.current.values()].map((sg) => anclaDe(sg.id, sg.esquinas ?? cuadradoDe(sg)));
    const conocidas = tarjetasRef.current;
    const candidatos = anclas.filter((a) => { const t = conocidas.get(a.clave); return t && t.tipo !== 'neutro'; });
    if (f) idEnfocado.current = null;
    else {
      const r = resolverEnfoque(candidatos.map((a) => ({ id: a.clave, centro: a.centro, lado: a.lado })), v, idEnfocado.current, idFijado.current);
      idEnfocado.current = r.enfoque;
      idFijado.current = r.fijado;
    }
    const escena = construirEscena(anclas, conocidas, (clave) => !!f || clave === idEnfocado.current, desplazamientos.current, v, medidaDe, lentePara(v, zoomRef.current ? 2 : 1));
    desplazamientos.current = escena.desplazamientos;
    ultimos.current = escena.elementos;
    // En vivo, lo dibujado pasa por el estabilizador para que un teléfono quieto dé tarjetas quietas.
    if (f) { estables.current = new Map(); destino.value = codificarEscena(escena.elementos); }
    else {
      const r = estabilizar(estables.current, codificarEscena(escena.elementos), Date.now());
      estables.current = r.estados;
      destino.value = r.escena;
    }
    const nueva = firma(escena.elementos, conocidas);
    if (nueva !== firmaRef.current) {
      firmaRef.current = nueva;
      setElementos(escena.elementos);
    }
  }, [destino]);

  // Cada código se pide una vez por sesión (juntando los de imágenes cercanas); las respuestas provisionales se
  // reintentan mientras el código se vea. Ver peticiones.ts.
  const peticiones = useRef<PeticionesTarjetas | null>(null);
  useEffect(() => {
    const p = crearPeticionesTarjetas(cargarTarjetas, (encontradas) => setTarjetas((actuales) => new Map([...actuales, ...encontradas])), esTarjetaProvisional);
    peticiones.current = p;
    return () => p.detener();
  }, []);
  const pedir = useCallback((ids: string[]) => peticiones.current?.querer(ids), []);

  const recargar = useCallback(async (id: string) => {
    const nuevas = await cargarTarjetas([id]).catch(() => null);
    // Si falla por falta de red, se conserva la tarjeta que ya se veía.
    if (nuevas) setTarjetas((actuales) => {
      const mezcla = new Map(actuales);
      for (const [clave, t] of nuevas) if (!esTarjetaProvisional(t) || !actuales.has(clave)) mezcla.set(clave, t);
      return mezcla;
    });
  }, []);

  // Datos nuevos, otro tamaño de pantalla o una foto congelada cambian lo que se dibuja.
  useEffect(() => { recalcular(); }, [tarjetas, vista, foto, zoom2x, recalcular]);

  useFocusEffect(useCallback(() => {
    setEnFoco(true);
    const id = recargarAlVolver.current;
    recargarAlVolver.current = null;
    if (id) void recargar(id);
    return () => setEnFoco(false);
  }, [recargar]));

  /** Llega una imagen analizada con todos sus códigos. */
  const alLeerImagen = useCallback(({ nativeEvent }: CodigosImagen) => {
    if (!enVivoRef.current) return;
    const detecciones = encontradosDe(nativeEvent.barcodes ?? []).map(deteccionDe);
    // El hilo de UI ya suaviza el movimiento, así que aquí cada imagen se toma tal cual.
    seguidos.current = actualizarSeguidos(seguidos.current, detecciones, Date.now(), 1);
    recalcular();
    pedir(detecciones.map((d) => d.id));
  }, [recalcular, pedir]);

  // Las tarjetas siguen medio segundo tras perder su código, aunque no lleguen imágenes nuevas.
  useEffect(() => {
    if (!enVivo) return;
    const temporizador = setInterval(() => {
      const siguientes = caducarSeguidos(seguidos.current, Date.now());
      if (siguientes !== seguidos.current) { seguidos.current = siguientes; recalcular(); }
    }, CADUCAR_CADA_MS);
    return () => clearInterval(temporizador);
  }, [enVivo, recalcular]);

  async function pausar() {
    if (!camara.current || fase !== 'vivo') return;
    setProblema(null);
    setFase('leyendo');
    try {
      const imagen = await camara.current.takePictureAsync({ quality: 0.8, shutterSound: false });
      const encontrados = encontradosDe(await scanFromURLAsync(imagen.uri, ['qr']));
      setFoto({ uri: imagen.uri, medida: medidaVertical({ width: imagen.width, height: imagen.height }), encontrados });
      pedir(encontrados.map((e) => e.id));
      if (encontrados.length) haptic.success(); else haptic.warning();
      setFase('foto');
    } catch {
      haptic.error();
      setProblema('No se pudo congelar la imagen');
      setFase('vivo');
    }
  }

  function seguirEnVivo() {
    seguidos.current = new Map();
    idFijado.current = null;
    setFoto(null);
    setFase('vivo');
  }

  function cerrarPanel(cambio: boolean) {
    const clave = elegida?.clave;
    setElegida(null);
    if (!clave) return;
    // Después puede abrirse un formulario o la ficha: la tarjeta se recarga al volver.
    recargarAlVolver.current = clave;
    if (cambio) void recargar(clave);
  }

  /** Tocar una tarjeta pequeña la agranda; tocar la grande abre el objeto. Gana la de encima (la grande). */
  function tocar(punto: Punto) {
    const tocada = ultimos.current.filter((e) => e.tarjeta).sort((a, b) => Number(b.grande) - Number(a.grande)).find((e) => dentroDe(e.esquinas, punto));
    if (!tocada?.tarjeta) return;
    haptic.tap();
    if (tocada.grande) { setElegida(tocada.tarjeta); return; }
    idFijado.current = tocada.clave;
    recalcular();
  }

  const camaraLista = !!permiso?.granted;
  const enPausa = fase === 'foto';
  const capa: ElementoCapa[] = elementos.map((e) => {
    // Los datos salen del mapa (cambian al guardar un evento aunque los QR a la vista sigan iguales).
    const t = tarjetas.get(e.clave);
    const tarjetaObjeto = t && t.tipo !== 'neutro' ? t : null;
    return { clave: e.clave, tarjeta: tarjetaObjeto, grande: e.grande, medida: tarjetaObjeto ? medidaDe(tarjetaObjeto, e.grande) : e.medida, medidas: tarjetaObjeto ? { pequena: medidaDe(tarjetaObjeto, false), grande: medidaDe(tarjetaObjeto, true) } : null, neutro: t?.tipo === 'neutro', textoNeutro: t?.tipo === 'neutro' ? textoNeutro(t.motivo) : null };
  });
  const neutros: Partial<Record<MotivoNeutro, number>> = {};
  let objetos = 0;
  for (const e of elementos) {
    const t = tarjetas.get(e.clave);
    if (t?.tipo === 'neutro') neutros[t.motivo] = (neutros[t.motivo] ?? 0) + 1;
    else if (t) objetos++;
  }
  const estado = estadoBarra({ enPausa, objetos, neutros, problema });
  const colorEstado = estado.tono === 'info' ? c.scannerAccent : c.onScanner;

  // También el borde inferior: la barra con «Pausa» debe quedar sobre los botones de navegación de Android.
  return <Screen dark edges={['top', 'bottom']}>
    <NavBar title="Vista aumentada" onDark right={!enPausa && camaraLista ? <View style={s.controles}>
      <Control icono={linterna ? 'flashlight' : 'flashlight-outline'} etiqueta={linterna ? 'Apagar la linterna' : 'Encender la linterna'} activo={linterna} alPulsar={() => setLinterna((v) => !v)} />
      <Control texto={zoom2x ? '2×' : '1×'} etiqueta={zoom2x ? 'Zoom 2×. Toca para volver a 1×' : 'Zoom 1×. Toca para acercar a 2×'} activo={zoom2x} alPulsar={() => setZoom2x((v) => !v)} />
    </View> : undefined} />
    <View style={s.escenario} onLayout={(e) => setVista({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {camaraLista && <CameraView ref={camara} style={StyleSheet.absoluteFill} facing="back" active={enFoco && !enPausa}
        zoom={zoom2x ? 2 : 0} enableTorch={linterna && !enPausa}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={leerTodo} {...({ onBarcodesFrame: alLeerImagen } as object)} />}
      {foto && <Image source={{ uri: foto.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />}
      {!camaraLista && <View style={s.sinCamara}><Ionicons name="camera-outline" color={c.onScanner} size={40} /><Text style={s.texto}>Para la vista aumentada, MemoraTag necesita usar la cámara.</Text></View>}

      <CapaTarjetas escena={mostrada} elementos={capa} c={c} tonoObjeto={tema.object} />

      {/* Lector de pantalla: un elemento por código. Los toques van a la capa de encima, que elige la tarjeta bajo el dedo. */}
      {elementos.map((e) => {
        const t = tarjetas.get(e.clave);
        if (!t) return null;
        const pts = e.tarjeta ? e.esquinas : e.qr;
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        const caja = { position: 'absolute' as const, left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
        const tarjetaObjeto = e.tarjeta;
        return tarjetaObjeto
          ? <Pressable key={`a-${e.clave}`} accessibilityRole="button" accessibilityLabel={etiquetaTarjeta(t)} accessibilityHint="Abre el panel del objeto" onPress={() => setElegida(tarjetaObjeto)} style={caja} />
          : <View key={`a-${e.clave}`} accessible accessibilityLabel={etiquetaTarjeta(t)} style={caja} />;
      })}
      {elementos.some((e) => e.tarjeta) && <Pressable importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill} onPress={(e) => tocar({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY })} />}

      {fase === 'leyendo' && <View style={s.leyendo}><ActivityIndicator color={c.onScanner} size="large" /><Text accessibilityLiveRegion="polite" style={s.texto}>Congelando la imagen…</Text></View>}
    </View>

    <View style={s.barra}>
      {camaraLista && <View style={s.estado} accessible accessibilityLiveRegion={estado.tono === 'error' ? 'assertive' : 'polite'} accessibilityLabel={`${estado.titulo}. ${estado.pista}`}>
        <View style={[s.iconoEstado, estado.tono !== 'info' && s.iconoEstadoAlerta]}><Ionicons name={estado.icono} size={22} color={colorEstado} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.tituloEstado} numberOfLines={1}>{estado.titulo}</Text>
          <Text style={s.pistaEstado} numberOfLines={1}>{estado.pista}</Text>
        </View>
      </View>}
      {!camaraLista ? <Button label={permiso && !permiso.canAskAgain ? 'Abrir ajustes del teléfono' : 'Permitir la cámara'} icon="camera-outline" onPress={() => { if (permiso && !permiso.canAskAgain) void Linking.openSettings(); else void pedirPermiso(); }} />
        : enPausa ? <Button label="Seguir en vivo" icon="play" variant="secondary" onPress={seguirEnVivo} />
        : <Button label="Pausa" icon="pause" variant="secondary" disabled={fase !== 'vivo'} onPress={() => void pausar()} accessibilityHint="Congela la imagen para elegir un objeto con calma" />}
    </View>

    {elegida && <PanelObjeto tarjeta={elegida} alCerrar={cerrarPanel} />}
  </Screen>;
}

/** Botón redondo de la barra superior (linterna, zoom). */
function Control({ icono, texto, etiqueta, activo, alPulsar }: { icono?: IconName; texto?: string; etiqueta: string; activo: boolean; alPulsar: () => void }) {
  const { c } = useTheme();
  const s = useStyles(crearEstilos);
  return <Pressable accessibilityRole="button" accessibilityLabel={etiqueta} accessibilityState={{ selected: activo }} onPress={() => { haptic.tap(); alPulsar(); }}
    style={({ pressed }) => [s.control, activo && { backgroundColor: c.onScanner }, pressed && { opacity: 0.75 }]}>
    {icono ? <Ionicons name={icono} size={20} color={activo ? c.scanner : c.onScanner} /> : <Text style={[s.textoControl, activo && { color: c.scanner }]}>{texto}</Text>}
  </Pressable>;
}

const crearEstilos = (c: Palette) => ({
  controles: { flexDirection: 'row', gap: space.sm },
  control: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: c.onScanner, alignItems: 'center', justifyContent: 'center' },
  textoControl: { ...type.label, color: c.onScanner },
  escenario: { flex: 1, overflow: 'hidden', backgroundColor: c.scanner },
  sinCamara: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxxl, gap: space.lg },
  texto: { ...type.body, color: c.onScanner, textAlign: 'center' },
  leyendo: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.scannerScrim, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  barra: { paddingHorizontal: space.xl, paddingVertical: space.lg, gap: space.md, alignItems: 'stretch' },
  // Alto fijo (título + una línea de pista) para que el botón de abajo no salte al cambiar el mensaje.
  estado: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  iconoEstado: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(143,168,255,0.16)' },
  iconoEstadoAlerta: { backgroundColor: 'rgba(255,255,255,0.14)' },
  tituloEstado: { ...type.label, color: c.onScanner },
  pistaEstado: { ...type.secondary, color: c.scannerMuted },
} as const);
