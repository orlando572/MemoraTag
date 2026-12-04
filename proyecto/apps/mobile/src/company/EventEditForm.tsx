import { Ionicons } from '@expo/vector-icons';
import type { ObjectEvent } from '@memoratag/contracts';
import DateTimePicker from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useUnsavedGuard } from '../forms/useUnsavedGuard';
import { Button, Footer, IconButton, Loading, NavBar, Screen, TextField } from '../ui/components';
import { useFeedback } from '../ui/feedback/FeedbackProvider';
import { haptic } from '../ui/feedback/haptics';
import { dayOf, formatDate, localDate, relativeDate } from '../ui/format';
import { KeyboardScrollView } from '../ui/keyboard-scroll';
import { useStyles, useTheme } from '../ui/theme';
import { radius, space, type, type Palette } from '../ui/tokens';
import { deleteEvent, listEvents, updateEvent } from './api';
import { useCompany } from './CompanyProvider';
import { CompanyProblem } from './Problem';
import { companyMessage, toCompanyError, type CompanyErrorKind } from './errors';
import { companyEventAppearance } from './events';
import { canDeleteEvent, canEditEvent } from './files';

/**
 * Edits title, details and date of a company event (its author or an admin). Admins can also delete it,
 * after confirming. The type does not change: an incident stays an incident.
 */
export function CompanyEventEditForm({ objectId, eventId }: { objectId: string; eventId: string }) {
  const Alert = useFeedback();
  const { c } = useTheme();
  const s = useStyles(makeStyles);
  const { org, userId } = useCompany();
  const titleInput = useRef<TextInput>(null);
  const [event, setEvent] = useState<ObjectEvent | null>(null);
  const [problem, setProblem] = useState<CompanyErrorKind | 'missing' | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  // Like the personal form, the date always has a value (events without one show their creation day).
  const [date, setDate] = useState<Date>(() => new Date());
  const [showPicker, setShowPicker] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    listEvents(objectId)
      .then((events) => {
        if (!alive) return;
        const found = events.find((e) => e.id === eventId) ?? null;
        if (!found) { setProblem('missing'); return; }
        setEvent(found);
        setTitle(found.title);
        setDescription(found.description);
        setDate(new Date(found.event_date ?? found.created_at));
      })
      .catch((e) => alive && setProblem(toCompanyError(e).kind));
    return () => { alive = false; };
  }, [objectId, eventId]);

  const originalDay = event ? dayOf(event.event_date ?? event.created_at) : null;
  const dirty = !!event && (title !== event.title || description !== event.description || localDate(date) !== originalDay);
  const guard = useUnsavedGuard(!saving && dirty);

  if (problem) return <Screen><NavBar title="Editar evento" />{problem === 'missing'
    ? <View style={s.content}><Text style={s.empty}>Este evento ya no existe. Puede que alguien lo haya eliminado.</Text></View>
    : <CompanyProblem kind={problem} onRetry={() => router.back()} />}</Screen>;
  if (!event) return <Screen><NavBar title="Editar evento" /><Loading /></Screen>;

  const look = companyEventAppearance(event, c);
  const mayEdit = canEditEvent(org?.role, event.created_by, userId);
  const mayDelete = canDeleteEvent(org?.role);

  async function save() {
    if (!title.trim()) { haptic.error(); setTitleError(true); titleInput.current?.focus(); AccessibilityInfo.announceForAccessibility('Falta el título del evento.'); return; }
    if (saving || !dirty) { if (!dirty) router.back(); return; }
    setSaving(true);
    try {
      // Noon avoids shifting the day when the server converts time zones (same as the create form).
      const event_date = new Date(`${localDate(date)}T12:00:00`).toISOString();
      await updateEvent(eventId, { title: title.trim(), description: description.trim(), event_date });
      guard.allowLeave();
      haptic.success();
      router.back();
      Alert.toast('Evento actualizado');
    } catch (e) {
      Alert.error('No se pudo guardar el cambio', companyMessage(toCompanyError(e).kind));
      setSaving(false);
    }
  }

  function remove() {
    Alert.alert('¿Eliminar este evento?', `«${event!.title}» desaparecerá de la historia del objeto para todo el equipo.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => { void confirmRemove(); } },
    ]);
  }

  async function confirmRemove() {
    setSaving(true);
    try {
      await deleteEvent(eventId);
      guard.allowLeave();
      router.back();
      Alert.toast('Evento eliminado');
    } catch (e) {
      Alert.error('No se pudo eliminar el evento', companyMessage(toCompanyError(e).kind));
      setSaving(false);
    }
  }

  const shown = localDate(date);
  return <Screen>
    <NavBar title="Editar evento" disabled={saving} right={mayDelete ? <IconButton icon="trash-outline" label="Eliminar evento" onPress={remove} disabled={saving} /> : undefined} />
    <KeyboardScrollView contentContainerStyle={s.content}>
      <View style={s.kind}><Ionicons name={look.icon} size={20} color={look.color} /><Text style={[s.kindText, { color: look.color }]}>{look.label}</Text></View>
      {!mayEdit && <Text style={s.empty}>Solo quien registró este evento o un administrador puede editarlo.</Text>}

      <TextField ref={titleInput} label="Título" value={title} maxLength={200} editable={mayEdit && !saving} error={titleError ? 'Escribe el título del evento.' : undefined}
        onChangeText={(value) => { setTitle(value); if (value.trim()) setTitleError(false); }} />
      <TextField label="Detalles" optional value={description} onChangeText={setDescription} editable={mayEdit && !saving} multiline textAlignVertical="top" maxLength={4000} style={{ minHeight: 100, paddingTop: space.md }} />

      <Text style={s.label}>Fecha</Text>
      <Pressable accessibilityRole="button" disabled={!mayEdit} accessibilityLabel={`Fecha del evento: ${formatDate(shown)}. Toca para cambiarla`} onPress={() => setShowPicker(true)} style={({ pressed }) => [s.field, pressed && { opacity: 0.7 }]}>
        <Ionicons name="calendar-outline" size={20} color={c.primary} />
        <Text style={s.fieldText}>{formatDate(shown)}</Text>
        <Text style={s.fieldDetail}>{relativeDate(shown)}</Text>
      </Pressable>
      {showPicker && <DateTimePicker value={date} mode="date" maximumDate={new Date()} display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, value) => { if (Platform.OS !== 'ios') setShowPicker(false); if (e.type !== 'dismissed' && value) setDate(value); }} />}
      {showPicker && Platform.OS === 'ios' && <Button label="Listo" variant="ghost" onPress={() => setShowPicker(false)} />}
    </KeyboardScrollView>
    {mayEdit && <Footer><Button label={saving ? 'Guardando…' : 'Guardar cambios'} icon="checkmark" loading={saving} onPress={() => void save()} style={{ flex: 1 }} /></Footer>}
  </Screen>;
}

const makeStyles = (c: Palette) => ({
  content: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.xxxl },
  kind: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.lg },
  kindText: { ...type.label },
  empty: { ...type.secondary, color: c.muted, marginBottom: space.lg },
  label: { ...type.label, color: c.ink, marginBottom: space.sm },
  field: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.inputBorder, borderRadius: radius.md, paddingHorizontal: space.lg },
  fieldText: { ...type.body, color: c.ink, flexShrink: 1 },
  fieldDetail: { ...type.secondary, color: c.muted, marginLeft: 'auto' },
} as const);
