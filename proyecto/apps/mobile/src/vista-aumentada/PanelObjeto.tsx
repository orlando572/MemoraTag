// Panel inferior que se abre al tocar la tarjeta enfocada: resumen, incidencias pendientes (resolver o reabrir),
// últimos eventos y accesos a los formularios de evento. `alCerrar(cambio)` avisa a la vista para recargar la tarjeta.
import { Ionicons } from '@expo/vector-icons';
import { personLabel } from '@memoratag/contracts';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { listEvents as listCompanyEvents, reopenEvent, resolveEvent } from '../company/api';
import { CompanyAvatar } from '../company/CompanyHome';
import { useCompany } from '../company/CompanyProvider';
import { companyMessage, toCompanyError } from '../company/errors';
import { companyEventAppearance } from '../company/events';
import { inventoryStatuses } from '../company/status';
import { dataChanged } from '../data/bus';
import { listEvents as listLocalEvents, setIssueResolved } from '../storage';
import { Badge, Button, Card, IconButton, ObjectCover, type IconName } from '../ui/components';
import { eventAppearance, eventTypes } from '../ui/event-types';
import { useFeedback } from '../ui/feedback/FeedbackProvider';
import { haptic } from '../ui/feedback/haptics';
import { dayOf, relativeDate } from '../ui/format';
import { useStyles, useTheme } from '../ui/theme';
import { radius, space, type, type Palette } from '../ui/tokens';
import type { TarjetaObjeto } from './tarjetas';

type EventoPanel = { id: string; tipo: string; titulo: string; dia: string; resueltoEn: string | null; autor: string | null; aspecto: { icon: IconName; color: string; soft: string; label: string } };

const RECIENTES = 3;
const registrables = ['note', 'issue', 'maintenance'] as const;

export function PanelObjeto({ tarjeta, alCerrar }: { tarjeta: TarjetaObjeto; alCerrar: (cambio: boolean) => void }) {
  const Alert = useFeedback();
  const { c } = useTheme();
  const s = useStyles(crearEstilos);
  const [eventos, setEventos] = useState<EventoPanel[] | null>(null);
  // Incidencias abiertas al abrir el panel; siguen en la lista tras resolverlas para poder reabrirlas.
  const [idsPendientes, setIdsPendientes] = useState<string[]>([]);
  const [fallo, setFallo] = useState<string | null>(null);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const [cambio, setCambio] = useState(false);
  const empresa = tarjeta.tipo === 'empresa';
  const { userId } = useCompany();

  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        const lista: EventoPanel[] = empresa
          ? (await listCompanyEvents(tarjeta.id)).map((e) => ({ id: e.id, tipo: e.type, titulo: e.title, dia: dayOf(e.event_date ?? e.created_at), resueltoEn: e.resolved_at ?? null, autor: e.created_by === userId ? 'Tú' : personLabel({ display_name: e.created_by_name, email: e.created_by_email }) || null, aspecto: companyEventAppearance(e, c) }))
          : (await listLocalEvents(tarjeta.id)).map((e) => ({ id: e.id, tipo: e.type, titulo: e.title, dia: e.event_date, resueltoEn: e.resolved_at ?? null, autor: null, aspecto: eventAppearance(e, c) }));
        lista.sort((a, b) => b.dia.localeCompare(a.dia));
        if (!vigente) return;
        setEventos(lista);
        setIdsPendientes(lista.filter((e) => e.tipo === 'issue' && !e.resueltoEn).map((e) => e.id));
      } catch (e) {
        if (vigente) setFallo(empresa ? companyMessage(toCompanyError(e).kind) : 'No se pudo leer la historia del objeto.');
      }
    })();
    return () => { vigente = false; };
  }, [tarjeta.id, empresa, c, userId]);

  /** Marca una incidencia como resuelta o la reabre. */
  async function alternar(evento: EventoPanel) {
    if (cambiando) return;
    const resolver = !evento.resueltoEn;
    setCambiando(evento.id);
    try {
      let resueltoEn: string | null;
      if (empresa) resueltoEn = (await (resolver ? resolveEvent(evento.id) : reopenEvent(evento.id))).resolved_at ?? null;
      else { resueltoEn = await setIssueResolved(evento.id, tarjeta.id, resolver); dataChanged(); }
      const aspecto = empresa ? companyEventAppearance({ type: 'issue', resolved_at: resueltoEn }, c) : eventAppearance({ type: 'issue', resolved_at: resueltoEn }, c);
      setEventos((lista) => lista && lista.map((e) => (e.id === evento.id ? { ...e, resueltoEn, aspecto } : e)));
      setCambio(true);
      haptic.success();
      Alert.toast(resolver ? 'Incidencia resuelta' : 'Incidencia reabierta');
    } catch (e) {
      Alert.error('No se pudo actualizar la incidencia', empresa ? companyMessage(toCompanyError(e).kind) : 'Vuelve a intentarlo.');
    } finally { setCambiando(null); }
  }

  /** Abre el formulario del evento (los parámetros de la ruta son los que ya usa la app). */
  function registrar(tipo: (typeof registrables)[number]) {
    alCerrar(cambio);
    if (empresa) router.push({ pathname: '/empresa/objeto/[id]/evento', params: { id: tarjeta.id, name: tarjeta.nombre, type: tipo } });
    else router.push({ pathname: '/object/[id]/event/new', params: { id: tarjeta.id, type: tipo } });
  }

  function abrirFicha() {
    alCerrar(cambio);
    router.push(empresa ? `/empresa/objeto/${tarjeta.id}` : `/object/${tarjeta.id}`);
  }

  const pendientes = (eventos ?? []).filter((e) => idsPendientes.includes(e.id));
  const recientes = (eventos ?? []).slice(0, RECIENTES);
  const abiertasAhora = pendientes.filter((e) => !e.resueltoEn).length;
  // Empresa y código interno (lo que se sepa), o «Objeto personal».
  const etiqueta = tarjeta.tipo === 'empresa' ? [tarjeta.nombreEmpresa, tarjeta.codigo].filter(Boolean).join(' · ') : 'Objeto personal';
  const incidenciasAbiertas = cambio ? tarjeta.incidenciasAbiertas - (idsPendientes.length - abiertasAhora) : tarjeta.incidenciasAbiertas;

  return <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={() => alCerrar(cambio)}>
    <Pressable accessibilityLabel="Cerrar el panel" style={s.fondo} onPress={() => alCerrar(cambio)} />
    <SafeAreaView edges={['bottom']} style={s.hoja}>
      <View style={s.asa} />
      <View style={s.cabecera}>
        {tarjeta.tipo === 'empresa'
          ? <CompanyAvatar object={{ id: tarjeta.id, name: tarjeta.nombre, color: tarjeta.color ?? '#DCEBE2', photo_updated_at: tarjeta.fotoActualizada ?? null }} size={56} />
          : <ObjectCover object={{ name: tarjeta.nombre, cover_image: tarjeta.portada ?? null, color: tarjeta.color ?? '#DCEBE2', icon: tarjeta.icono }} size={56} />}
        <View style={{ flex: 1 }}>
          {!!etiqueta && <Text style={s.etiqueta}>{etiqueta}</Text>}
          <Text accessibilityRole="header" numberOfLines={2} style={s.nombre}>{tarjeta.nombre}</Text>
          {tarjeta.tipo === 'empresa' && <Badge style={{ marginTop: space.sm }} tone={inventoryStatuses[tarjeta.estado].tone} icon={inventoryStatuses[tarjeta.estado].icon} label={inventoryStatuses[tarjeta.estado].label} />}
        </View>
        <IconButton icon="close" label="Cerrar el panel" onPress={() => alCerrar(cambio)} />
      </View>
      <ScrollView contentContainerStyle={s.contenido}>
        <Card style={s.resumen}>
          <Resumen icono={incidenciasAbiertas > 0 ? 'alert-circle' : 'checkmark-circle'} color={incidenciasAbiertas > 0 ? c.danger : c.success} colorTexto={incidenciasAbiertas > 0 ? c.danger : c.ink}
            texto={incidenciasAbiertas > 0 ? `${incidenciasAbiertas} ${incidenciasAbiertas === 1 ? 'incidencia abierta' : 'incidencias abiertas'}` : 'Sin incidencias abiertas'} />
          <Resumen icono="build-outline" color={tarjeta.ultimoMantenimiento ? c.warning : c.muted} colorTexto={c.ink}
            texto={tarjeta.ultimoMantenimiento ? `Último mantenimiento: ${relativeDate(/^\d{4}-\d{2}-\d{2}$/.test(tarjeta.ultimoMantenimiento) ? tarjeta.ultimoMantenimiento : dayOf(tarjeta.ultimoMantenimiento)).toLowerCase()}` : 'Sin mantenimientos registrados'} />
        </Card>

        {eventos === null && !fallo && <ActivityIndicator style={{ marginVertical: space.xl }} color={c.primary} />}
        {fallo && <Text accessibilityLiveRegion="polite" style={s.fallo}>{fallo}</Text>}

        {pendientes.length > 0 && <>
          <Text accessibilityRole="header" style={s.seccion}>Incidencias pendientes</Text>
          {pendientes.map((evento) => <View key={evento.id} style={s.incidencia}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[s.tituloIncidencia, evento.resueltoEn && { color: c.muted }]} numberOfLines={2}>{evento.titulo}</Text>
              <Badge tone={evento.resueltoEn ? 'success' : 'danger'} icon={evento.resueltoEn ? 'checkmark-circle' : 'alert-circle'} label={evento.resueltoEn ? 'Resuelta' : 'Abierta'} />
            </View>
            <Button label={evento.resueltoEn ? 'Reabrir' : 'Marcar resuelta'} icon={evento.resueltoEn ? 'refresh' : 'checkmark'} variant="ghost" loading={cambiando === evento.id} disabled={!!cambiando}
              onPress={() => { void alternar(evento); }} style={{ minHeight: 44, paddingHorizontal: space.sm }}
              accessibilityLabel={evento.resueltoEn ? `Reabrir incidencia ${evento.titulo}` : `Marcar como resuelta la incidencia ${evento.titulo}`} />
          </View>)}
        </>}

        {eventos && <>
          <Text accessibilityRole="header" style={s.seccion}>Últimos eventos</Text>
          {recientes.length === 0 ? <Text style={s.vacio}>Aún no tiene eventos.</Text> : recientes.map((evento) => <View key={evento.id} style={s.evento} accessible accessibilityLabel={`${evento.aspecto.label}: ${evento.titulo}, ${relativeDate(evento.dia)}`}>
            <View style={[s.punto, { backgroundColor: evento.aspecto.soft }]}><Ionicons name={evento.aspecto.icon} size={18} color={evento.aspecto.color} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.tituloEvento} numberOfLines={1}>{evento.titulo}</Text>
              <Text style={s.datosEvento}>{[evento.aspecto.label, relativeDate(evento.dia), evento.autor && `Por ${evento.autor}`].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>)}
        </>}

        <Text accessibilityRole="header" style={s.seccion}>Registrar</Text>
        <View style={s.acciones}>
          {registrables.map((tipo) => {
            const info = eventTypes[tipo];
            return <Pressable key={tipo} accessibilityRole="button" accessibilityLabel={`Registrar ${info.label.toLowerCase()}`} onPress={() => registrar(tipo)}
              style={({ pressed }) => [s.accion, { backgroundColor: info.soft(c) }, pressed && { opacity: 0.75 }]}>
              <Ionicons name={info.icon} size={24} color={info.color(c)} />
              {/* Siempre en una línea: «Mantenimiento» se encoge un poco en vez de partirse. */}
              <Text style={s.textoAccion} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{info.label}</Text>
            </Pressable>;
          })}
        </View>
        <Button label="Abrir ficha completa" icon="open-outline" variant="secondary" onPress={abrirFicha} style={{ marginTop: space.lg }} />
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

/** Una línea del resumen con su icono. */
function Resumen({ icono, texto, color, colorTexto }: { icono: IconName; texto: string; color: string; colorTexto: string }) {
  const s = useStyles(crearEstilos);
  return <View style={s.lineaResumen} accessible accessibilityLabel={texto}><Ionicons name={icono} size={22} color={color} /><Text style={[s.textoResumen, { color: colorTexto }]}>{texto}</Text></View>;
}

const crearEstilos = (c: Palette) => ({
  fondo: { flex: 1, backgroundColor: c.scrim },
  hoja: { backgroundColor: c.canvas, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '85%' },
  asa: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, marginTop: space.sm },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, paddingTop: space.md },
  etiqueta: { ...type.mini, color: c.primary },
  nombre: { ...type.section, color: c.ink },
  contenido: { paddingHorizontal: space.xl, paddingBottom: space.xxl },
  resumen: { gap: space.md, marginTop: space.lg },
  lineaResumen: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  textoResumen: { ...type.label, flex: 1 },
  fallo: { ...type.secondary, color: c.muted, marginTop: space.lg },
  seccion: { ...type.label, color: c.ink, marginTop: space.xl, marginBottom: space.sm },
  incidencia: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingVertical: 4 },
  tituloIncidencia: { ...type.secondary, color: c.ink, flex: 1 },
  vacio: { ...type.secondary, color: c.muted },
  evento: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  punto: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tituloEvento: { ...type.label, color: c.ink },
  datosEvento: { ...type.mini, color: c.muted },
  acciones: { flexDirection: 'row', gap: space.sm },
  accion: { flex: 1, minHeight: 76, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.sm, paddingHorizontal: 4 },
  textoAccion: { ...type.label, color: c.ink, textAlign: 'center', alignSelf: 'stretch' },
} as const);
