'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { LoaderCircle, Pencil, Trash2 } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, RequiredNote } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/features/toast/toast';
import { errorMessage, type WebEvent } from '@/lib/api';
import { browserApi } from '@/lib/api-client';

/** Local day (YYYY-MM-DD) of a timestamp, for the date input. */
function dayOf(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** «Editar» (its author or an admin) and «Eliminar» (admins) for one event of the history. */
export function EventActions({ event, canEdit, canDelete }: { event: WebEvent; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [title, setTitle] = useState(event.title);
  const [date, setDate] = useState(dayOf(event.event_date));
  const [description, setDescription] = useState(event.description);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!canEdit && !canDelete) return null;

  function open() {
    setTitle(event.title);
    setDate(dayOf(event.event_date));
    setDescription(event.description);
    setTitleError(null);
    setError(null);
    setEditing(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setTitleError('Escribe el título del evento.');
      return document.getElementById(`edit-title-${event.id}`)?.focus();
    }
    setTitleError(null);
    setBusy(true);
    setError(null);
    try {
      await browserApi().events.update(event.id, { title: title.trim(), description, event_date: date ? new Date(`${date}T12:00:00`).toISOString() : null });
      toast('Evento actualizado');
      setEditing(false);
      router.refresh();
    } catch (failure) {
      setError(errorMessage(failure, { 403: 'Solo puedes editar tus propios eventos.' }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="-mr-2 -mt-2 flex shrink-0 gap-0.5">
      {canEdit ? (
        <Button variant="ghost" size="icon" className="size-9 text-muted-foreground hover:text-foreground" onClick={open} aria-label={`Editar el evento ${event.title}`} title="Editar">
          <Pencil aria-hidden />
        </Button>
      ) : null}
      {canDelete ? (
        <Button variant="ghost" size="icon" className="size-9 text-muted-foreground hover:text-foreground" onClick={() => setRemoving(true)} aria-label={`Eliminar el evento ${event.title}`} title="Eliminar">
          <Trash2 aria-hidden />
        </Button>
      ) : null}

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogTitle>Editar evento</DialogTitle>
          <DialogDescription>Los cambios quedan marcados como «Editado».</DialogDescription>
          <form onSubmit={save} noValidate className="mt-6 space-y-5">
            <Field id={`edit-title-${event.id}`} label="Título" required error={titleError}>
              {(p) => <Input {...p} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}
            </Field>
            <Field id={`edit-date-${event.id}`} label="Fecha (opcional)">
              {(p) => <Input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
            </Field>
            <Field id={`edit-desc-${event.id}`} label="Descripción">
              {(p) => <Textarea {...p} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} />}
            </Field>
            <RequiredNote />
            {error ? <ErrorAlert>{error}</ErrorAlert> : null}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={busy}>
                {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
                {busy ? 'Guardando…' : 'Guardar cambios'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="¿Eliminar este evento?"
        description={`«${event.title}» desaparecerá de la historia del objeto para todo el equipo.`}
        confirmLabel="Eliminar evento"
        onConfirm={async () => {
          await browserApi().events.remove(event.id);
          toast('Evento eliminado');
          router.refresh();
        }}
      />
    </div>
  );
}
