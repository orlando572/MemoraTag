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
import { type CardModel } from './cards';

type ObjectCardModel = Exclude<CardModel, { kind: 'neutral' }>;
type PanelEvent = { id: string; type: string; title: string; day: string; resolvedAt: string | null; author: string | null; look: { icon: IconName; color: string; soft: string; label: string } };

const RECENT = 3;
const registrable = ['note', 'issue', 'maintenance'] as const;

/**
 * Bottom panel of an object chosen in the augmented view: summary, pending incidents (resolve / reopen),
 * last events and shortcuts to the existing event forms. `onClose(changed)` lets the view refresh the card.
 */
export function ObjectPanel({ card, onClose }: { card: ObjectCardModel; onClose: (changed: boolean) => void }) {
  const Alert = useFeedback();
  const { c } = useTheme();
  const s = useStyles(makeStyles);
  const [events, setEvents] = useState<PanelEvent[] | null>(null);
  // Incidents that were open when the panel opened; they stay listed after resolving so they can be reopened.
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const company = card.kind === 'company';
  const { userId } = useCompany();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list: PanelEvent[] = company
          ? (await listCompanyEvents(card.id)).map((e) => ({ id: e.id, type: e.type, title: e.title, day: dayOf(e.event_date ?? e.created_at), resolvedAt: e.resolved_at ?? null, author: e.created_by === userId ? 'Tú' : personLabel({ display_name: e.created_by_name, email: e.created_by_email }) || null, look: companyEventAppearance(e, c) }))
          : (await listLocalEvents(card.id)).map((e) => ({ id: e.id, type: e.type, title: e.title, day: e.event_date, resolvedAt: e.resolved_at ?? null, author: null, look: eventAppearance(e, c) }));
        list.sort((a, b) => b.day.localeCompare(a.day));
        if (!alive) return;
        setEvents(list);
        setPendingIds(list.filter((e) => e.type === 'issue' && !e.resolvedAt).map((e) => e.id));
      } catch (e) {
        if (alive) setFailed(company ? companyMessage(toCompanyError(e).kind) : 'No se pudo leer la historia del objeto.');
      }
    })();
    return () => { alive = false; };
  }, [card.id, company, c, userId]);

  async function toggle(event: PanelEvent) {
    if (toggling) return;
    const resolve = !event.resolvedAt;
    setToggling(event.id);
    try {
      let resolvedAt: string | null;
      if (company) resolvedAt = (await (resolve ? resolveEvent(event.id) : reopenEvent(event.id))).resolved_at ?? null;
      else { resolvedAt = await setIssueResolved(event.id, card.id, resolve); dataChanged(); }
      const look = company ? companyEventAppearance({ type: 'issue', resolved_at: resolvedAt }, c) : eventAppearance({ type: 'issue', resolved_at: resolvedAt }, c);
      setEvents((list) => list && list.map((e) => (e.id === event.id ? { ...e, resolvedAt, look } : e)));
      setChanged(true);
      haptic.success();
      Alert.toast(resolve ? 'Incidencia resuelta' : 'Incidencia reabierta');
    } catch (e) {
      Alert.error('No se pudo actualizar la incidencia', company ? companyMessage(toCompanyError(e).kind) : 'Vuelve a intentarlo.');
    } finally { setToggling(null); }
  }

  function register(kind: (typeof registrable)[number]) {
    onClose(changed);
    if (company) router.push({ pathname: '/empresa/objeto/[id]/evento', params: { id: card.id, name: card.name, type: kind } });
    else router.push({ pathname: '/object/[id]/event/new', params: { id: card.id, type: kind } });
  }

  function openSheet() {
    onClose(changed);
    router.push(company ? `/empresa/objeto/${card.id}` : `/object/${card.id}`);
  }

  const pending = (events ?? []).filter((e) => pendingIds.includes(e.id));
  const recent = (events ?? []).slice(0, RECENT);
  const openNow = pending.filter((e) => !e.resolvedAt).length;
  // Company name and internal code (only what is known), or «Objeto personal».
  const tag = company ? [card.orgLabel, card.code].filter(Boolean).join(' · ') : 'Objeto personal';
  const openIssues = changed ? card.openIssues - (pendingIds.length - openNow) : card.openIssues;

  return <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={() => onClose(changed)}>
    <Pressable accessibilityLabel="Cerrar el panel" style={s.scrim} onPress={() => onClose(changed)} />
    <SafeAreaView edges={['bottom']} style={s.sheet}>
      <View style={s.handle} />
      <View style={s.head}>
        {company
          ? <CompanyAvatar object={{ id: card.id, name: card.name, color: card.color ?? '#DCEBE2', photo_updated_at: card.photoUpdatedAt ?? null }} size={56} />
          : <ObjectCover object={{ name: card.name, cover_image: card.cover ?? null, color: card.color ?? '#DCEBE2', icon: card.icon }} size={56} />}
        <View style={{ flex: 1 }}>
          {!!tag && <Text style={s.tag}>{tag}</Text>}
          <Text accessibilityRole="header" numberOfLines={2} style={s.name}>{card.name}</Text>
          {company && <Badge style={{ marginTop: space.sm }} tone={inventoryStatuses[card.status].tone} icon={inventoryStatuses[card.status].icon} label={inventoryStatuses[card.status].label} />}
        </View>
        <IconButton icon="close" label="Cerrar el panel" onPress={() => onClose(changed)} />
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Card style={s.summary}>
          <Summary icon={openIssues > 0 ? 'alert-circle' : 'checkmark-circle'} color={openIssues > 0 ? c.danger : c.success} textColor={openIssues > 0 ? c.danger : c.ink}
            text={openIssues > 0 ? `${openIssues} ${openIssues === 1 ? 'incidencia abierta' : 'incidencias abiertas'}` : 'Sin incidencias abiertas'} />
          <Summary icon="build-outline" color={card.lastMaintenance ? c.warning : c.muted} textColor={c.ink}
            text={card.lastMaintenance ? `Último mantenimiento: ${relativeDate(/^\d{4}-\d{2}-\d{2}$/.test(card.lastMaintenance) ? card.lastMaintenance : dayOf(card.lastMaintenance)).toLowerCase()}` : 'Sin mantenimientos registrados'} />
        </Card>

        {events === null && !failed && <ActivityIndicator style={{ marginVertical: space.xl }} color={c.primary} />}
        {failed && <Text accessibilityLiveRegion="polite" style={s.failed}>{failed}</Text>}

        {pending.length > 0 && <>
          <Text accessibilityRole="header" style={s.section}>Incidencias pendientes</Text>
          {pending.map((event) => <View key={event.id} style={s.issue}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[s.issueTitle, event.resolvedAt && { color: c.muted }]} numberOfLines={2}>{event.title}</Text>
              <Badge tone={event.resolvedAt ? 'success' : 'danger'} icon={event.resolvedAt ? 'checkmark-circle' : 'alert-circle'} label={event.resolvedAt ? 'Resuelta' : 'Abierta'} />
            </View>
            <Button label={event.resolvedAt ? 'Reabrir' : 'Marcar resuelta'} icon={event.resolvedAt ? 'refresh' : 'checkmark'} variant="ghost" loading={toggling === event.id} disabled={!!toggling}
              onPress={() => { void toggle(event); }} style={{ minHeight: 44, paddingHorizontal: space.sm }}
              accessibilityLabel={event.resolvedAt ? `Reabrir incidencia ${event.title}` : `Marcar como resuelta la incidencia ${event.title}`} />
          </View>)}
        </>}

        {events && <>
          <Text accessibilityRole="header" style={s.section}>Últimos eventos</Text>
          {recent.length === 0 ? <Text style={s.empty}>Aún no tiene eventos.</Text> : recent.map((event) => <View key={event.id} style={s.event} accessible accessibilityLabel={`${event.look.label}: ${event.title}, ${relativeDate(event.day)}`}>
            <View style={[s.dot, { backgroundColor: event.look.soft }]}><Ionicons name={event.look.icon} size={18} color={event.look.color} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.eventTitle} numberOfLines={1}>{event.title}</Text>
              <Text style={s.eventMeta}>{[event.look.label, relativeDate(event.day), event.author && `Por ${event.author}`].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>)}
        </>}

        <Text accessibilityRole="header" style={s.section}>Registrar</Text>
        <View style={s.actions}>
          {registrable.map((kind) => {
            const info = eventTypes[kind];
            return <Pressable key={kind} accessibilityRole="button" accessibilityLabel={`Registrar ${info.label.toLowerCase()}`} onPress={() => register(kind)}
              style={({ pressed }) => [s.action, { backgroundColor: info.soft(c) }, pressed && { opacity: 0.75 }]}>
              <Ionicons name={info.icon} size={24} color={info.color(c)} />
              {/* One line always: «Mantenimiento» shrinks a little instead of breaking mid-word. */}
              <Text style={s.actionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{info.label}</Text>
            </Pressable>;
          })}
        </View>
        <Button label="Abrir ficha completa" icon="open-outline" variant="secondary" onPress={openSheet} style={{ marginTop: space.lg }} />
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

function Summary({ icon, text, color, textColor }: { icon: IconName; text: string; color: string; textColor: string }) {
  const s = useStyles(makeStyles);
  return <View style={s.summaryItem} accessible accessibilityLabel={text}><Ionicons name={icon} size={22} color={color} /><Text style={[s.summaryText, { color: textColor }]}>{text}</Text></View>;
}

const makeStyles = (c: Palette) => ({
  scrim: { flex: 1, backgroundColor: c.scrim },
  sheet: { backgroundColor: c.canvas, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '85%' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, marginTop: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, paddingTop: space.md },
  tag: { ...type.mini, color: c.primary },
  name: { ...type.section, color: c.ink },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxl },
  summary: { gap: space.md, marginTop: space.lg },
  summaryItem: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  summaryText: { ...type.label, flex: 1 },
  failed: { ...type.secondary, color: c.muted, marginTop: space.lg },
  section: { ...type.label, color: c.ink, marginTop: space.xl, marginBottom: space.sm },
  issue: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingVertical: 4 },
  issueTitle: { ...type.secondary, color: c.ink, flex: 1 },
  empty: { ...type.secondary, color: c.muted },
  event: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  dot: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  eventTitle: { ...type.label, color: c.ink },
  eventMeta: { ...type.mini, color: c.muted },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1, minHeight: 76, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.sm, paddingHorizontal: 4 },
  actionText: { ...type.label, color: c.ink, textAlign: 'center', alignSelf: 'stretch' },
} as const);
