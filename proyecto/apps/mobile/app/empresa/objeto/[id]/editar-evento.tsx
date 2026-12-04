import { useLocalSearchParams } from 'expo-router';
import { CompanyEventEditForm } from '../../../../src/company/EventEditForm';

export default function EditCompanyEvent() {
  const { id, eventId } = useLocalSearchParams<{ id: string; eventId: string }>();
  return <CompanyEventEditForm objectId={id} eventId={eventId} />;
}
