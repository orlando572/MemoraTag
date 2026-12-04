import { useLocalSearchParams } from 'expo-router';
import { CompanyEventForm } from '../../../../src/company/EventForm';

export default function CompanyEvent() {
  const { id, name, type } = useLocalSearchParams<{ id: string; name?: string; type?: string }>();
  // Preselected type when coming from the augmented view.
  const initialType = type === 'issue' || type === 'maintenance' ? type : 'note';
  return <CompanyEventForm objectId={id} objectName={name ?? 'Objeto de la empresa'} initialType={initialType} />;
}
