import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { resolutionPath, resolveCode } from '../../src/resolve-tag';
import { isShortCode } from '../../src/tag';
import { Button, ErrorMessage, Loading, NavBar, Screen } from '../../src/ui/components';
import { useStyles } from '../../src/ui/theme';
import { space, type, type Palette } from '../../src/ui/tokens';

/** Opened by mtg://<code> links (QR read with the system camera, NFC tag with the app closed). */
export default function OpenByCode() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const s = useStyles(makeStyles);
  const [problem, setProblem] = useState<{ text: string; archived?: boolean } | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!code || !isShortCode(code)) { setProblem({ text: 'Este enlace no es de MemoraTag.' }); return; }
    resolveCode(code, () => alive && setSearching(true))
      .then((result) => {
        if (!alive) return;
        if (result.kind === 'problem') setProblem(result);
        else router.replace(resolutionPath(result));
      })
      .catch(() => alive && setProblem({ text: 'No se pudo consultar el almacenamiento. Vuelve a intentarlo.' }));
    return () => { alive = false; };
  }, [code]);

  if (!problem) return <Screen><NavBar title="Abriendo objeto" /><Loading />{searching && <Text accessibilityLiveRegion="polite" style={s.hint}>Buscando en tu empresa…</Text>}</Screen>;
  return <Screen>
    <NavBar title="Abrir objeto" />
    <ErrorMessage text={problem.text} />
    {problem.archived && <Button label="Ver objetos archivados" icon="archive-outline" style={s.button} onPress={() => router.replace('/archived')} />}
    <Button label="Ir al inicio" icon="home-outline" variant="secondary" style={s.button} onPress={() => router.replace('/')} />
  </Screen>;
}

const makeStyles = (c: Palette) => ({
  hint: { ...type.secondary, color: c.muted, textAlign: 'center', marginTop: space.lg },
  button: { marginHorizontal: space.xl, marginTop: space.md },
} as const);
