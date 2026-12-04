import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { forwardRef, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { photoUri } from '../object-photos';
import { objectIcon } from '../objects/icons';
import { useRevealOnFocus } from './keyboard-scroll';
import { useStyles, useTheme } from './theme';
import { fonts, radius, space, type, type Palette } from './tokens';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Page container: themed background, safe area and status bar style. */
export function Screen({ children, edges = ['top'], style, dark }: { children: ReactNode; edges?: Edge[]; style?: StyleProp<ViewStyle>; dark?: boolean }) {
  const { c, dark: isDark } = useTheme();
  return <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: dark ? c.scanner : c.canvas }, style]}>
    <StatusBar style={dark || isDark ? 'light' : 'dark'} />
    {children}
  </SafeAreaView>;
}

/** Top bar with a 48 dp back button, a centred title and an optional trailing action. */
export function NavBar({ title, onBack, right, disabled, onDark }: { title?: string; onBack?: () => void; right?: ReactNode; disabled?: boolean; onDark?: boolean }) {
  const s = useStyles(navStyles);
  const { c } = useTheme();
  return <View style={s.nav}>
    <IconButton icon="arrow-back" label="Volver" disabled={disabled} onPress={onBack ?? (() => router.back())} tone={onDark ? 'onDark' : 'surface'} />
    {title ? <Text accessibilityRole="header" numberOfLines={1} style={[s.title, onDark && { color: c.onScanner }]}>{title}</Text> : <View style={{ flex: 1 }} />}
    {right ?? <View style={s.spacer} />}
  </View>;
}
const navStyles = (c: Palette) => ({
  nav: { minHeight: 64, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { flex: 1, textAlign: 'center', color: c.ink, ...type.section },
  spacer: { width: 48 },
} as const);

type ButtonProps = { label: string; onPress: () => void; icon?: IconName; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; accessibilityLabel?: string; accessibilityHint?: string };

/** Buttons are at least 52 dp tall and always show a text label (icons are a complement). */
export function Button({ label, onPress, icon, variant = 'primary', disabled, loading, style, accessibilityLabel, accessibilityHint }: ButtonProps) {
  const s = useStyles(buttonStyles);
  const { c } = useTheme();
  const fg = variant === 'primary' ? c.onPrimary : variant === 'danger' ? c.danger : c.primary;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} accessibilityState={{ disabled: !!disabled, busy: !!loading }} disabled={disabled || loading} onPress={onPress}
    style={({ pressed }) => [s.base, s[variant], (pressed || disabled) && s.dim, style]}>
    {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
    <Text style={[s.text, { color: fg }]}>{label}</Text>
  </Pressable>;
}
const buttonStyles = (c: Palette) => ({
  base: { minHeight: 52, borderRadius: radius.md, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  primary: { backgroundColor: c.primary },
  secondary: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.inputBorder },
  ghost: { backgroundColor: 'transparent' },
  danger: { backgroundColor: c.dangerSoft },
  text: { ...type.label },
  dim: { opacity: 0.6 },
} as const);

/** Icon-only button: 48 dp target and a mandatory accessible label. */
export function IconButton({ icon, label, onPress, disabled, tone = 'surface', badge, size = 'md' }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; tone?: 'surface' | 'soft' | 'onDark' | 'onPhoto'; badge?: boolean; size?: 'md' | 'sm' }) {
  const { c } = useTheme();
  // `sm` looks smaller but keeps a ~48 px touch area through hitSlop.
  const box = size === 'sm' ? 36 : 48;
  const bg = tone === 'surface' ? c.surface : tone === 'soft' ? c.primarySoft : tone === 'onDark' ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.45)';
  const fg = tone === 'surface' ? c.ink : tone === 'soft' ? c.onPrimarySoft : '#FFFFFF';
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={size === 'sm' ? 6 : 4}
    style={({ pressed }) => [{ width: box, height: box, borderRadius: size === 'sm' ? radius.sm : radius.md, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', borderWidth: tone === 'surface' ? 1 : 0, borderColor: c.line }, (pressed || disabled) && { opacity: 0.6 }]}>
    <Ionicons name={icon} size={size === 'sm' ? 18 : 22} color={fg} />
    {badge && <View style={{ position: 'absolute', top: 10, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: c.warning }} />}
  </Pressable>;
}

/** Selectable pill used for filters and option groups. */
export function Chip({ label, selected, onPress, icon, color, count }: { label: string; selected?: boolean; onPress: () => void; icon?: IconName; color?: string; count?: number }) {
  const { c } = useTheme();
  const tint = color ?? c.primary;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={count === undefined ? label : `${label}, ${count}`} onPress={onPress}
    style={({ pressed }) => [{ minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: selected ? tint : c.line, backgroundColor: selected ? c.surfaceAlt : c.surface }, pressed && { opacity: 0.7 }]}>
    {icon && <Ionicons name={icon} size={17} color={tint} />}
    <Text style={{ ...type.label, color: selected ? c.ink : c.muted }}>{label}</Text>
    {count !== undefined && <Text style={{ ...type.secondary, color: c.muted }}>{count}</Text>}
    {selected && <Ionicons name="checkmark" size={16} color={tint} />}
  </Pressable>;
}

/** Small status label. Colour is never the only cue: it always carries text and, optionally, an icon. */
export function Badge({ label, tone = 'neutral', icon, style }: { label: string; tone?: 'neutral' | 'primary' | 'danger' | 'success' | 'warning'; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const map = { neutral: [c.surfaceAlt, c.muted], primary: [c.primarySoft, c.onPrimarySoft], danger: [c.dangerSoft, c.danger], success: [c.successSoft, c.success], warning: [c.warningSoft, c.warning] } as const;
  const [bg, fg] = map[tone];
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }, style]}>
    {icon && <Ionicons name={icon} size={14} color={fg} />}
    <Text style={{ ...type.mini, color: fg }}>{label}</Text>
  </View>;
}

export function Card({ children, style, onPress, accessibilityLabel, accessibilityHint }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string; accessibilityHint?: string }) {
  const { c } = useTheme();
  const base = { backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, padding: space.lg };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} onPress={onPress} style={({ pressed }) => [base, style, pressed && { opacity: 0.75 }]}>{children}</Pressable>;
}

export function SectionHeader({ title, detail, right }: { title: string; detail?: string; right?: ReactNode }) {
  const { c } = useTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, marginBottom: space.md }}>
    <Text accessibilityRole="header" style={{ ...type.section, color: c.ink, flexShrink: 1 }}>{title}</Text>
    {right ?? (detail ? <Text style={{ ...type.secondary, color: c.muted }}>{detail}</Text> : null)}
  </View>;
}

/** Empty states explain what the space is for and offer the next step. */
export function EmptyState({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: { label: string; onPress: () => void; icon?: IconName } }) {
  const { c } = useTheme();
  return <View style={{ alignItems: 'center', paddingHorizontal: space.xxl, paddingVertical: space.xxxl }}>
    <View style={{ width: 76, height: 76, borderRadius: 26, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg }}><Ionicons name={icon} size={32} color={c.onPrimarySoft} /></View>
    <Text accessibilityRole="header" style={{ ...type.section, color: c.ink, textAlign: 'center' }}>{title}</Text>
    <Text style={{ ...type.body, color: c.muted, textAlign: 'center', marginTop: space.sm }}>{text}</Text>
    {action && <Button label={action.label} icon={action.icon} variant="secondary" onPress={action.onPress} style={{ marginTop: space.xl }} />}
  </View>;
}

type FieldProps = TextInputProps & { label: string; optional?: boolean; error?: string; hint?: string; /** No space below the field, for a field that is alone in its card. */ flush?: boolean; /** Control shown inside the field, on the right (for example, show password). */ trailing?: ReactNode };

/** Labelled input; errors are shown next to the field, in text, and announced. */
export const TextField = forwardRef<TextInput, FieldProps>(function TextField({ label, optional, error, hint, flush, trailing, style, onFocus, ...input }, ref) {
  const { c } = useTheme();
  // Inside a KeyboardScrollView the whole field (label, input, error) is kept above the keyboard.
  const reveal = useRevealOnFocus();
  const box = useRef<View>(null);
  return <View ref={box} style={{ marginBottom: flush ? 0 : space.xl }}>
    <Text style={{ ...type.label, color: c.ink, marginBottom: space.sm }}>{label}{optional && <Text style={{ color: c.muted, fontFamily: fonts.body }}> · opcional</Text>}</Text>
    <View style={{ justifyContent: 'center' }}>
      <TextInput ref={ref} accessibilityLabel={label} accessibilityHint={error ?? hint} placeholderTextColor={c.muted}
        onFocus={(e) => { if (reveal && box.current) reveal(box.current); onFocus?.(e); }}
        style={[{ minHeight: 54, backgroundColor: c.surface, borderWidth: error ? 2 : 1, borderColor: error ? c.danger : c.inputBorder, borderRadius: radius.md, paddingHorizontal: space.lg, color: c.ink, ...type.body }, !!trailing && { paddingRight: 56 }, style]} {...input} />
      {!!trailing && <View style={{ position: 'absolute', right: 4, top: 0, bottom: 0, justifyContent: 'center' }}>{trailing}</View>}
    </View>
    {error ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}><Ionicons name="alert-circle" size={16} color={c.danger} /><Text accessibilityLiveRegion="polite" style={{ ...type.secondary, color: c.danger }}>{error}</Text></View>
      : hint ? <Text style={{ ...type.secondary, color: c.muted, marginTop: 6 }}>{hint}</Text> : null}
  </View>;
});

/** Object thumbnail: its photo, or its icon on its colour. */
export function ObjectCover({ object, size = 64 }: { object: { name: string; cover_image: string | null; color: string; icon?: string | null }; size?: number }) {
  const theme = useTheme();
  const tone = theme.object(object.color);
  const uri = photoUri(object.cover_image);
  return <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: tone.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
    {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : <Ionicons name={objectIcon(object.icon, object.name)} size={size * 0.46} color={tone.fg} />}
  </View>;
}

/** `status` paints the centre of the icon green or red; `statusLabel` says the same to screen readers. */
/** Without `onPress` it only shows a state (for example, the NFC tag to someone who cannot write it). */
export function QuickAction({ icon, title, detail, onPress, done, status, statusLabel }: { icon: keyof typeof Ionicons.glyphMap; title: string; detail?: string; onPress?: () => void; done?: boolean; status?: 'ok' | 'missing'; statusLabel?: string }) {
  const { c } = useTheme();
  return <Card onPress={onPress} accessibilityLabel={[title, statusLabel, detail].filter(Boolean).join('. ')} style={{ flex: 1, padding: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: done ? c.primarySoft : c.surface, borderColor: done ? c.primarySoft : c.line }}>
    <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={24} color={done ? c.onPrimarySoft : c.primary} />
      {status && <View style={{ position: 'absolute', width: 5, height: 5, borderRadius: 2.5, backgroundColor: status === 'ok' ? c.success : c.danger }} />}
    </View>
    <View style={{ flex: 1 }}>
      <Text style={{ ...type.label, color: done ? c.onPrimarySoft : c.ink }} numberOfLines={1}>{title}</Text>
      {!!detail && <Text style={{ ...type.secondary, color: done ? c.onPrimarySoft : c.muted }} numberOfLines={2}>{detail}</Text>}
    </View>
  </Card>;
}

/** Bottom action area that stays above the gesture bar. */
export function Footer({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  return <View style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: Math.max(insets.bottom, space.lg), borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.canvas }}>{children}</View>;
}

/**
 * Main actions of both homes: augmented view on the left (Android only), «Escanear» in the centre (the
 * widest, main action) and «+» to create an object on the right (only when the user can create).
 */
export function HomeActions({ onAugmented, onScan, onNew, newLabel }: { onAugmented?: () => void; onScan: () => void; onNew?: () => void; newLabel: string }) {
  const s = useStyles(homeActionStyles);
  const { c } = useTheme();
  return <Footer>
    {onAugmented && <Pressable accessibilityRole="button" accessibilityLabel="Vista aumentada: ver varios objetos con la cámara" onPress={onAugmented} style={({ pressed }) => [s.square, s.soft, pressed && s.dim]}>
      <Ionicons name="glasses-outline" size={26} color={c.onPrimarySoft} />
    </Pressable>}
    <Button label="Escanear" icon="scan-outline" accessibilityLabel="Escanear código QR o etiqueta NFC" onPress={onScan} style={{ flex: 1 }} />
    {onNew && <Pressable accessibilityRole="button" accessibilityLabel={newLabel} onPress={onNew} style={({ pressed }) => [s.square, s.soft, pressed && s.dim]}>
      <Ionicons name="add" size={28} color={c.onPrimarySoft} />
    </Pressable>}
  </Footer>;
}
const homeActionStyles = (c: Palette) => ({
  square: { width: 52, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  soft: { backgroundColor: c.primarySoft },
  dim: { opacity: 0.6 },
} as const);

export function Loading() {
  const { c } = useTheme();
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl }}><ActivityIndicator color={c.primary} size="large" /></View>;
}

export function ErrorMessage({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const { c } = useTheme();
  return <View style={{ alignItems: 'center', padding: space.xxl, gap: space.md }}>
    <Ionicons name="cloud-offline-outline" size={28} color={c.danger} />
    <Text accessibilityLiveRegion="polite" style={{ ...type.body, color: c.ink, textAlign: 'center' }}>{text}</Text>
    {onRetry && <Button label="Reintentar" icon="refresh" variant="secondary" onPress={onRetry} />}
  </View>;
}

/** Password field with an eye button on the right that shows or hides what is typed. */
export const PasswordField = forwardRef<TextInput, Omit<FieldProps, 'secureTextEntry' | 'trailing'>>(function PasswordField(props, ref) {
  const { c } = useTheme();
  const [visible, setVisible] = useState(false);
  const label = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
  return <TextField ref={ref} {...props} secureTextEntry={!visible} trailing={
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: visible }} hitSlop={8} onPress={() => setVisible((v) => !v)}
      style={({ pressed }) => [{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={c.muted} />
    </Pressable>
  } />;
});
