import { router } from 'expo-router';
import { NfcScreen } from '../src/NfcScreen';

export default function ReadNfc() {
  return <NfcScreen onFound={(id) => router.replace(`/object/${id}`)} onCompanyFound={(id) => router.replace(`/empresa/objeto/${id}`)} />;
}
