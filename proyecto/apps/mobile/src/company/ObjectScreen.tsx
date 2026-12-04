import { personLabel, type InventoryObject, type InventoryStatus, type ObjectEvent } from '@memoratag/contracts';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { countEvents, effectiveEventFilter, showTypeFilters, typesWithEvents, type EventFilter } from '../objects/history';
import { dayOf, formatDate, monthLabel, relativeDate } from '../ui/format';
import { Badge, Button, Card, Chip, EmptyState, Footer, IconButton, Loading, NavBar, QuickAction, Screen } from '../ui/components';
import { eventTypes } from '../ui/event-types';
import { haptic } from '../ui/feedback/haptics';
import { useFeedback } from '../ui/feedback/FeedbackProvider';
import { useStyles, useTheme } from '../ui/theme';
import { radius, space, type, type Palette } from '../ui/tokens';
import { changeStatus, getObject, listEvents, reopenEvent, resolveEvent } from './api';
import { EventAttachments } from './Attachments';
import { AvatarView, CompanyAvatar, useObjectPhoto } from './CompanyHome';
import { useCompany } from './CompanyProvider';
import { canEditEvent, canWriteNfc } from './files';
import { companyMessage, toCompanyError, type CompanyErrorKind } from './errors';
import { companyEventAppearance, replaceEvent, resolvedByText } from './events';
import { nfcLabel } from './nfc';
import { CompanyProblem } from './Problem';
import { inventoryStatuses } from './status';

/** Company object sheet: data, status (icon + text) and history, with the two field actions. */
export function CompanyObjectScreen({ id }: { id: string }) {
  const Alert = useFeedback();
  const { org, userId } = useCompany();
  const { c } = useTheme();
  const s = useStyles(makeStyles);
  const [object, setObject] = useState<InventoryObject | null>(null);
  const [events, setEvents] = useState<ObjectEvent[]>([]);
  const [error, setError] = useState<CompanyErrorKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [filter, setFilter] = useState<EventFilter>('all');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [found, history] = await Promise.all([getObject(id), listEvents(id)]);
      setObject(found);
      setEvents([...history].sort((a, b) => (b.event_date ?? b.created_at).localeCompare(a.event_date ?? a.created_at)));
    } catch (e) { setError(toCompanyError(e).kind); }
  }, [id]);

  // Reload when coming back from the event form.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const back = () => router.canGoBack() ? router.back() : router.replace('/');

  // History like the personal sheet: type filters (when there are two kinds or more) and groups by month.
  const counts = useMemo(() => countEvents(events), [events]);
  const activeFilter = effectiveEventFilter(filter, counts);
  useEffect(() => { if (filter !== activeFilter) setFilter(activeFilter); }, [filter, activeFilter]);
  const groups = useMemo(() => {
    const result: { month: string; items: ObjectEvent[] }[] = [];
    for (const event of events.filter((e) => activeFilter === 'all' || e.type === activeFilter)) {
      const month = monthLabel(dayOf(event.event_date ?? event.created_at));
      if (result.at(-1)?.month === month) result.at(-1)!.items.push(event);
      else result.push({ month, items: [event] });
    }
    return result;
  }, [events, activeFilter]);
  // Summary card, computed from the history (same as the personal «incidencias abiertas / último mantenimiento»).
  const openIssues = events.filter((e) => e.type === 'issue' && !e.resolved_at).length;
  const lastMaintenance = events.filter((e) => e.type === 'maintenance').map((e) => dayOf(e.event_date ?? e.created_at)).sort().at(-1) ?? null;

  if (error && !object) return <Screen><NavBar onBack={back} /><CompanyProblem kind={error} onRetry={() => { void load(); }} /></Screen>;
  if (!object) return <Screen><NavBar onBack={back} /><Loading /></Screen>;

  const status = inventoryStatuses[object.status];
  const archived = !!object.archived_at;

  async function setStatus(next: InventoryStatus) {
    if (busy || next === object!.status) return;
    setBusy(true);
    try {
      setObject(await changeStatus(object!.id, next));
      Alert.toast(`Estado: ${inventoryStatuses[next].label}`);
    } catch (e) { Alert.error('No se pudo cambiar el estado', companyMessage(toCompanyError(e).kind)); }
    finally { setBusy(false); }
  }

  async function toggleIssue(event: ObjectEvent) {
    if (toggling) return;
    const resolve = !event.resolved_at;
    setToggling(event.id);
    try {
      const updated = await (resolve ? resolveEvent(event.id) : reopenEvent(event.id));
      setEvents((items) => replaceEvent(items, updated));
      haptic.success();
      Alert.toast(resolve ? 'Incidencia resuelta' : 'Incidencia reabierta', { action: { label: 'Deshacer', onPress: () => void toggleIssue(updated) } });
    } catch (e) { Alert.error('No se pudo actualizar la incidencia', companyMessage(toCompanyError(e).kind)); }
    finally { setToggling(null); }
  }

  const fields: { icon: keyof typeof Ionicons.glyphMap; label: string; value?: string | null }[] = [
    { icon: 'pricetags-outline', label: 'Categoría', value: object.category },
    { icon: 'location-outline', label: 'Ubicación', value: object.location },
    { icon: 'person-outline', label: 'Responsable', value: object.assignee },
    { icon: 'calendar-outline', label: 'Fecha de alta', value: formatDate(dayOf(object.created_at)) },
  ];
  const params = { id: object.id, name: object.name, code: object.short_code ?? '' };
  const nfcParams = { ...params, nfc: object.nfc_written_at ?? '' };

  return <Screen>
    <NavBar title="Objeto de la empresa" onBack={back} />
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.hero}>
        <HeroPhoto object={object} />
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={s.name}>{object.name}</Text>
          {!!object.internal_code && <View style={s.code} accessible accessibilityLabel={`Código ${object.internal_code}`}><Ionicons name="barcode-outline" size={16} color={c.muted} /><Text style={s.codeText}>{object.internal_code}</Text></View>}
          {archived && <Badge style={{ marginTop: space.sm }} tone="neutral" icon="archive-outline" label="Archivado" />}
        </View>
      </View>
      {!!object.description && <Text style={s.description}>{object.description}</Text>}

      {/* QR and NFC as in the personal sheet. Only admins write tags; members see the state. */}
      <View style={s.quick}>
        <QuickAction icon="qr-code-outline" title="Código QR" onPress={archived ? undefined : () => router.push({ pathname: '/empresa/objeto/[id]/qr', params })} />
        <QuickAction icon="radio-outline" title="Etiqueta NFC" status={object.nfc_written_at ? 'ok' : 'missing'} statusLabel={nfcLabel(object.nfc_written_at)} done={!!object.nfc_written_at}
          onPress={!archived && canWriteNfc(org?.role) ? () => router.push({ pathname: '/empresa/objeto/[id]/nfc', params: nfcParams }) : undefined} />
      </View>

      <Card style={s.summary}>
        <View style={s.summaryRow} accessible accessibilityLabel={openIssues ? `${openIssues} ${openIssues === 1 ? 'incidencia abierta' : 'incidencias abiertas'}` : 'Sin incidencias abiertas'}>
          <Ionicons name={openIssues ? 'alert-circle' : 'checkmark-circle'} size={22} color={openIssues ? c.danger : c.success} />
          <Text style={[s.summaryText, { color: openIssues ? c.danger : c.ink }]}>{openIssues ? `${openIssues} ${openIssues === 1 ? 'incidencia abierta' : 'incidencias abiertas'}` : 'Sin incidencias abiertas'}</Text>
        </View>
        <View style={s.summaryRow} accessible accessibilityLabel={lastMaintenance ? `Último mantenimiento: ${formatDate(lastMaintenance)}` : 'Sin mantenimientos registrados'}>
          <Ionicons name="build-outline" size={20} color={lastMaintenance ? c.warning : c.muted} />
          <Text style={s.summaryText}>{lastMaintenance ? `Último mantenimiento: ${relativeDate(lastMaintenance).toLowerCase()}` : 'Sin mantenimientos registrados'}</Text>
        </View>
      </Card>

      <Text accessibilityRole="header" style={s.label}>Estado</Text>
      <View accessibilityRole="radiogroup" style={s.segments}>
        {(Object.keys(inventoryStatuses) as InventoryStatus[]).map((key) => {
          const item = inventoryStatuses[key];
          const selected = object.status === key;
          return <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: archived || busy }} accessibilityLabel={item.label} accessibilityHint={selected ? undefined : 'Cambia el estado del objeto'}
            disabled={archived || busy} onPress={() => { haptic.tap(); void setStatus(key); }} style={({ pressed }) => [s.segment, selected && { backgroundColor: c.primarySoft, borderColor: c.primary, borderWidth: 2 }, pressed && { opacity: 0.75 }]}>
            <Ionicons name={selected ? item.icon : (`${item.icon}-outline` as keyof typeof Ionicons.glyphMap)} size={20} color={selected ? c.onPrimarySoft : c.muted} />
            <Text style={[s.segmentText, selected && { color: c.onPrimarySoft }]} numberOfLines={2}>{item.label}</Text>
          </Pressable>;
        })}
      </View>

      <Card style={s.fields}>
        {fields.map((field) => <View key={field.label} style={s.field} accessible accessibilityLabel={`${field.label}: ${field.value || 'sin indicar'}`}>
          <View style={s.fieldIcon}><Ionicons name={field.icon} size={18} color={c.onPrimarySoft} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.fieldLabel}>{field.label}</Text>
            <Text style={s.fieldValue}>{field.value || '—'}</Text>
          </View>
        </View>)}
      </Card>

      <View style={s.historyHead}>
        <Text accessibilityRole="header" style={s.section}>Historia</Text>
        <Text style={s.count}>{events.length} {events.length === 1 ? 'evento' : 'eventos'}</Text>
      </View>
      {error && <Text accessibilityLiveRegion="polite" style={s.stale}>{companyMessage(error)}</Text>}
      {showTypeFilters(counts) && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters} accessibilityLabel="Filtrar por tipo">
        <Chip label="Todos" count={counts.all} selected={activeFilter === 'all'} onPress={() => { haptic.tap(); setFilter('all'); }} />
        {typesWithEvents(counts).map((key) => <Chip key={key} label={eventTypes[key].plural} icon={eventTypes[key].icon} color={eventTypes[key].color(c)} count={counts[key]} selected={activeFilter === key} onPress={() => { haptic.tap(); setFilter(key); }} />)}
      </ScrollView>}

      {events.length === 0 ? <EmptyState icon="time-outline" title="Aquí empieza su historia" text="Registra el primer evento de este objeto." /> :
        groups.length === 0 ? <EmptyState icon="filter-outline" title="Sin eventos de este tipo" text="No hay eventos de este tipo." action={{ label: 'Ver todos', onPress: () => setFilter('all') }} /> :
        groups.map((group) => <View key={group.month}>
          <Text accessibilityRole="header" style={s.month}>{group.month}</Text>
          {group.items.map((event, index) => {
            const look = companyEventAppearance(event, c);
            const resolvedBy = resolvedByText(event);
            const day = dayOf(event.event_date ?? event.created_at);
            const author = event.created_by === userId ? 'Tú' : personLabel({ display_name: event.created_by_name, email: event.created_by_email });
            return <View key={event.id} style={s.event}>
              <View style={s.rail}>
                <View style={[s.dot, { backgroundColor: look.soft }]}><Ionicons name={look.icon} size={20} color={look.color} /></View>
                {index < group.items.length - 1 && <View style={[s.line, { backgroundColor: c.line }]} />}
              </View>
              <Card style={s.eventCard}>
                <View style={s.eventHead}>
                  <Text style={[s.eventMeta, { color: look.color }]} accessibilityLabel={`${look.label}, ${formatDate(day)}${event.edited_at ? ', editado' : ''}`}>{look.label} · {relativeDate(day)}{event.edited_at ? <Text style={s.edited}> · Editado</Text> : null}</Text>
                  {/* Members edit their own events; admins edit (and delete) any. */}
                  {!archived && canEditEvent(org?.role, event.created_by, userId) && <IconButton icon="pencil-outline" size="sm" label={`Editar el evento ${event.title}`} onPress={() => router.push({ pathname: '/empresa/objeto/[id]/editar-evento', params: { id: object.id, eventId: event.id } })} />}
                </View>
                <Text style={s.eventTitle}>{event.title}</Text>
                {!!event.description && <Text style={s.eventText}>{event.description}</Text>}
                {!!author && <Text style={s.author}>Por {author}</Text>}
                <EventAttachments files={event.files} />
                {event.type === 'issue' && <>
                  <View style={s.issueRow}>
                    <Badge style={{ alignSelf: 'center' }} tone={event.resolved_at ? 'success' : 'danger'} icon={event.resolved_at ? 'checkmark-circle' : 'alert-circle'} label={event.resolved_at ? `Resuelta ${relativeDate(dayOf(event.resolved_at)).toLowerCase()}` : 'Abierta'} />
                    {!archived && <Button label={event.resolved_at ? 'Reabrir' : 'Marcar resuelta'} icon={event.resolved_at ? 'refresh' : 'checkmark'} variant="ghost" loading={toggling === event.id} disabled={!!toggling}
                      onPress={() => { void toggleIssue(event); }} style={{ minHeight: 44, paddingHorizontal: space.sm }}
                      accessibilityLabel={event.resolved_at ? `Reabrir incidencia ${event.title}` : `Marcar como resuelta la incidencia ${event.title}`} />}
                  </View>
                  {resolvedBy && <Text style={s.resolvedBy}>{resolvedBy}</Text>}
                </>}
              </Card>
            </View>;
          })}
        </View>)}
    </ScrollView>
    {!archived && <Footer><Button label="Registrar evento" icon="add" onPress={() => router.push({ pathname: '/empresa/objeto/[id]/evento', params })} style={{ flex: 1 }} /></Footer>}
  </Screen>;
}

/** Avatar of the sheet; with a photo it is bigger and opens it full screen. */
function HeroPhoto({ object }: { object: InventoryObject }) {
  const { url, renew } = useObjectPhoto(object);
  const [open, setOpen] = useState(false);
  if (!object.photo_updated_at) return <CompanyAvatar object={object} size={72} />;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={`Ver la foto de ${object.name} a pantalla completa`} disabled={!url} onPress={() => setOpen(true)} style={({ pressed }) => pressed && { opacity: 0.8 }}>
      <AvatarView object={object} size={96} url={url} onError={renew} />
    </Pressable>
    <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ alignItems: 'flex-end', padding: space.lg }}><IconButton icon="close" label="Cerrar foto" tone="onDark" onPress={() => setOpen(false)} /></View>
        {url ? <Image accessibilityLabel={`Foto de ${object.name}`} source={{ uri: url }} style={{ flex: 1 }} resizeMode="contain" onError={renew} />
          : <Text style={{ ...type.body, color: '#fff', textAlign: 'center', marginTop: space.xl }}>No se pudo cargar la foto.</Text>}
      </SafeAreaView>
    </Modal>
  </>;
}

const makeStyles = (c: Palette) => ({
  content: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.xxxl },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  name: { ...type.title, color: c.ink },
  code: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  codeText: { ...type.label, color: c.muted },
  description: { ...type.body, color: c.muted, marginTop: space.lg },
  label: { ...type.label, color: c.ink, marginTop: space.xl, marginBottom: space.sm },
  segments: { flexDirection: 'row', gap: space.sm },
  segment: { flex: 1, minHeight: 64, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', gap: 4, padding: space.sm },
  segmentText: { ...type.mini, color: c.ink, textAlign: 'center' },
  fields: { gap: space.lg, marginTop: space.lg },
  field: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  fieldIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { ...type.secondary, color: c.muted },
  fieldValue: { ...type.label, color: c.ink },
  quick: { flexDirection: 'row', gap: space.md, marginTop: space.lg },
  summary: { gap: space.md, marginTop: space.md },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  summaryText: { ...type.label, color: c.ink, flex: 1 },
  filters: { gap: space.sm, paddingBottom: space.lg },
  month: { ...type.mini, color: c.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: space.sm, marginBottom: space.md },
  author: { ...type.secondary, color: c.muted, marginTop: 6 },
  issueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.md, gap: space.sm, flexWrap: 'wrap' },
  historyHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: space.xxl, marginBottom: space.md },
  count: { ...type.secondary, color: c.muted },
  section: { ...type.section, color: c.ink },
  stale: { ...type.secondary, color: c.muted, marginBottom: space.md },
  event: { flexDirection: 'row', gap: space.md },
  rail: { width: 40, alignItems: 'center' },
  dot: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  line: { width: 2, flex: 1, marginVertical: 4 },
  eventCard: { flex: 1, marginBottom: space.md },
  eventMeta: { ...type.mini, flex: 1 },
  eventHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginRight: -space.sm },
  edited: { color: c.muted },
  eventTitle: { ...type.card, color: c.ink },
  eventText: { ...type.body, color: c.muted, marginTop: 4 },
  resolvedBy: { ...type.secondary, color: c.success },
} as const);
