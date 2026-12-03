'use client';

import { useState, useSyncExternalStore } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DisplayNameForm } from './display-name-form';

const DISMISSED = 'memoratag.name-prompt.dismissed';

/**
 * Asks once for a display name to accounts that have none (created before names existed).
 * «Cerrar» hides it for this browser session; it can always be set in Ajustes.
 */
function wasDismissed() {
  try {
    return sessionStorage.getItem(DISMISSED) === '1';
  } catch {
    return false; // Without storage, ask anyway.
  }
}
const noSubscription = () => () => {};

export function NamePrompt() {
  // The server renders it closed; the browser opens it unless it was closed in this session.
  const dismissed = useSyncExternalStore(noSubscription, wasDismissed, () => true);
  const [closed, setClosed] = useState(false);
  const open = !dismissed && !closed;
  const setOpen = (value: boolean) => setClosed(!value);

  function close() {
    try {
      sessionStorage.setItem(DISMISSED, '1');
    } catch {
      /* Nothing to remember. */
    }
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogContent>
        <DialogTitle>¿Cómo te llamas?</DialogTitle>
        <DialogDescription>Tu equipo verá tu nombre en lugar de tu correo. Puedes cambiarlo cuando quieras en Ajustes.</DialogDescription>
        <div className="mt-6">
          <DisplayNameForm initial="" autoFocus onSaved={() => setOpen(false)} onCancel={close} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
