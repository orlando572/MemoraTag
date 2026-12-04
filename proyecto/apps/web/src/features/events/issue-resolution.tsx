'use client';

import { personLabel } from '@memoratag/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CircleCheck, RotateCcw } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useToast } from '@/features/toast/toast';
import { errorMessage, type WebEvent } from '@/lib/api';
import { browserApi } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

const messages = { 409: 'Este objeto está archivado y sus incidencias ya no se pueden cambiar.' };

/** State of an incident and the «Marcar resuelta» / «Reabrir» action (admins and members). */
export function IssueResolution({ event, disabled, currentUserId }: { event: WebEvent; disabled: boolean; currentUserId?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resolved = !!event.resolved_at;
  const who = event.resolved_by && event.resolved_by === currentUserId ? 'ti' : personLabel({ display_name: event.resolved_by_name, email: event.resolved_by_email }) || 'alguien de la empresa';

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const api = browserApi().events;
      await (resolved ? api.reopen(event.id) : api.resolve(event.id));
      toast(resolved ? 'Incidencia reabierta' : 'Incidencia resuelta');
      router.refresh();
    } catch (failure) {
      setError(errorMessage(failure, messages));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {resolved ? (
          <p className="text-sm font-semibold text-success">
            Resuelta por <span className="break-all">{who}</span> · <span className="whitespace-nowrap">{formatDateTime(event.resolved_at!)}</span>
          </p>
        ) : (
          <p className="text-sm font-semibold text-destructive">Abierta</p>
        )}
        {disabled ? null : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={toggle}
            aria-label={resolved ? `Reabrir la incidencia ${event.title}` : `Marcar como resuelta la incidencia ${event.title}`}
          >
            {resolved ? <RotateCcw className="size-4" aria-hidden /> : <CircleCheck className="size-4" aria-hidden />}
            {resolved ? 'Reabrir' : 'Marcar resuelta'}
          </Button>
        )}
      </div>
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}
    </div>
  );
}
