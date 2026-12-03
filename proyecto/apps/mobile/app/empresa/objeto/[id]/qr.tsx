import { useLocalSearchParams } from 'expo-router';
import { QrScreenView } from '../../../../src/QrCard';
import { tagLink } from '../../../../src/tag';
import { ErrorMessage, NavBar, Screen } from '../../../../src/ui/components';

// The QR of a company object holds mtg://<short code>, like the personal ones.
export default function CompanyQr() {
  const { name, code } = useLocalSearchParams<{ id: string; name?: string; code?: string }>();
  if (!code) return <Screen><NavBar title="Código QR" /><ErrorMessage text="Este objeto todavía no tiene código QR. Vuelve a abrirlo con conexión." /></Screen>;
  return <QrScreenView name={name ?? 'Objeto de la empresa'} value={tagLink(code)} />;
}
