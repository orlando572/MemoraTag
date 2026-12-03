'use client';

import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DisplayNameForm } from './display-name-form';

/** «Tu nombre» in Ajustes: shows it and lets the user change it. */
export function AccountName({ name }: { name: string | null }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <DisplayNameForm initial={name ?? ''} autoFocus onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />;
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-sm text-muted-foreground">Nombre</p>
        <p className="mt-1 text-lg font-semibold">{name ?? <span className="text-muted-foreground">Sin nombre: tu equipo ve tu correo</span>}</p>
      </div>
      <Button variant="secondary" onClick={() => setEditing(true)}>
        <Pencil aria-hidden />
        {name ? 'Cambiar nombre' : 'Añadir nombre'}
      </Button>
    </div>
  );
}
