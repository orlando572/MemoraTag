import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { EventForm } from '../../../../src/forms/EventForm';
import { findActiveObject, type EventType, type MemoryObject } from '../../../../src/storage';
import { ErrorMessage, Loading, NavBar, Screen } from '../../../../src/ui/components';

export default function NewEvent() {
  const { id, type } = useLocalSearchParams<{ id: string; type?: string }>();
  // Preselected type when coming from the augmented view («Nota», «Incidencia», «Mantenimiento»).
  const initialType: EventType = type === 'issue' || type === 'maintenance' ? type : 'note';
  const [object, setObject] = useState<MemoryObject | null | undefined>(undefined);
  useEffect(() => { findActiveObject(id).then(setObject).catch(() => setObject(null)); }, [id]);
  if (object === undefined) return <Screen><NavBar title="Registrar evento" /><Loading /></Screen>;
  if (!object) return <Screen><NavBar title="Registrar evento" /><ErrorMessage text="Este objeto ya no está disponible." /></Screen>;
  return <EventForm objectId={object.id} objectName={object.name} initialType={initialType} />;
}
