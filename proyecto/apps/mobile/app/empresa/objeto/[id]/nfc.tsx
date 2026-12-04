import { useLocalSearchParams } from 'expo-router';
import { NfcScreen } from '../../../../src/NfcScreen';
import { markCompanyNfcWritten } from '../../../../src/company/api';
import { useCompany } from '../../../../src/company/CompanyProvider';
import { canWriteNfc } from '../../../../src/company/files';
import { ErrorMessage, NavBar, Screen } from '../../../../src/ui/components';

// Writes mtg://<short code> for a company object. Admin only; the backend records that the tag was written.
export default function WriteCompanyNfc() {
  const { id, name, nfc, code } = useLocalSearchParams<{ id: string; name?: string; nfc?: string; code?: string }>();
  const { org } = useCompany();
  if (!canWriteNfc(org?.role)) return <Screen><NavBar title="Etiqueta NFC" /><ErrorMessage text="Solo los administradores de la empresa pueden escribir etiquetas NFC." /></Screen>;
  if (!code) return <Screen><NavBar title="Etiqueta NFC" /><ErrorMessage text="Este objeto todavía no tiene código. Vuelve a abrirlo con conexión." /></Screen>;
  return <NfcScreen company object={{ id, name: name ?? 'Objeto de la empresa', short_code: code, nfc_written_at: nfc || null }} onCompanyWritten={markCompanyNfcWritten} />;
}
