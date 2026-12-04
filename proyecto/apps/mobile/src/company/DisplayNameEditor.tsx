import { DISPLAY_NAME_MAX } from '@memoratag/contracts';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, IconButton, TextField } from '../ui/components';
import { useFeedback } from '../ui/feedback/FeedbackProvider';
import { useStyles } from '../ui/theme';
import { space, type, type Palette } from '../ui/tokens';
import { useCompany } from './CompanyProvider';
import { companyMessage, toCompanyError } from './errors';

/** «Tu nombre» of the company account: shown instead of the email to the rest of the team. */
export function DisplayNameEditor() {
  const Alert = useFeedback();
  const s = useStyles(makeStyles);
  const company = useCompany();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = company.displayName;

  async function save() {
    const next = value.trim();
    if (!next) { setError('Escribe tu nombre.'); return; }
    setBusy(true);
    setError(null);
    try {
      await company.saveDisplayName(next);
      setEditing(false);
      Alert.toast('Nombre guardado');
    } catch (e) {
      setError(companyMessage(toCompanyError(e).kind));
    } finally { setBusy(false); }
  }

  if (name === undefined) return null; // Not known yet (or offline): nothing to show.
  if (!editing) return <View style={s.row}>
    <View style={{ flex: 1 }}>
      <Text style={s.label}>{name ?? 'Sin nombre'}</Text>
      <Text style={s.hint}>{name ? 'Tu equipo ve este nombre en lugar de tu correo.' : 'Tu equipo ve tu correo. Añade tu nombre para que te reconozcan.'}</Text>
    </View>
    <IconButton icon={name ? 'pencil-outline' : 'person-add-outline'} tone="soft" label={name ? 'Cambiar tu nombre' : 'Añadir tu nombre'} onPress={() => { setValue(name ?? ''); setError(null); setEditing(true); }} />
  </View>;
  return <View style={{ gap: space.sm }}>
    <TextField label="Tu nombre" value={value} onChangeText={setValue} maxLength={DISPLAY_NAME_MAX} autoComplete="name" textContentType="name" autoFocus editable={!busy} error={error ?? undefined} hint="Por ejemplo, Ana Torres" flush />
    <View style={s.buttons}>
      <Button label="Guardar" icon="checkmark" loading={busy} onPress={() => void save()} style={{ flex: 1 }} />
      <Button label="Cancelar" variant="secondary" disabled={busy} onPress={() => setEditing(false)} style={{ flex: 1 }} />
    </View>
  </View>;
}

const makeStyles = (c: Palette) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  label: { ...type.label, color: c.ink },
  hint: { ...type.secondary, color: c.muted },
  buttons: { flexDirection: 'row', gap: space.sm },
} as const);
