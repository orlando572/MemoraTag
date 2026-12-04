'use client';

import { DISPLAY_NAME_MAX } from '@memoratag/contracts';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/features/toast/toast';
import { errorMessage } from '@/lib/api';
import { browserApi } from '@/lib/api-client';

/** Validates a display name; returns the problem or null. */
export function displayNameProblem(value: string) {
  const name = value.trim();
  if (!name) return 'Escribe tu nombre.';
  if (name.length > DISPLAY_NAME_MAX) return `El nombre no puede pasar de ${DISPLAY_NAME_MAX} caracteres.`;
  return null;
}

/** Field + save button for the name other people see instead of the email. */
export function DisplayNameForm({ initial, onSaved, onCancel, autoFocus }: { initial: string; onSaved?: () => void; onCancel?: () => void; autoFocus?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(initial);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const problem = displayNameProblem(value);
    setFieldError(problem);
    if (problem) return document.getElementById('display-name')?.focus();
    setBusy(true);
    try {
      await browserApi().me.update(value.trim());
      toast('Nombre guardado');
      onSaved?.();
      router.refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <Field id="display-name" label="Tu nombre" required error={fieldError} hint="Lo verá tu equipo en la historia de los objetos, en lugar de tu correo.">
        {(p) => <Input {...p} maxLength={DISPLAY_NAME_MAX} autoComplete="name" placeholder="Por ejemplo, Ana Torres" value={value} onChange={(e) => setValue(e.target.value)} autoFocus={autoFocus} />}
      </Field>
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
          {busy ? 'Guardando…' : 'Guardar'}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
        ) : null}
      </div>
    </form>
  );
}
