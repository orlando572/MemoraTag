import type { BackupEvent, BackupObject } from './backup-format';

type Run = (sql: string, ...values: (string | null)[]) => Promise<unknown>;

// The caller must run this function inside an exclusive transaction.
export async function writeBackupRows(run: Run, objects: BackupObject[], events: BackupEvent[], profileName: string | null) {
  // Fields added after format v1 was published (nfc_written_at, icon, resolved_at, short_code) are optional:
  // a backup that predates them never clears the current value.
  // Short codes: an object already on the phone keeps its code (its labels are printed). A new object
  // takes the code from the backup unless another object here already uses it; then it is left null and
  // the caller draws a new one (assignMissingCodes). The NFC mark only survives when the code is kept,
  // because the tag holds the code; marks from backups without codes belong to old tags and are dropped.
  for (const object of objects) {
    const code = object.short_code ?? null;
    const keeps = 'NOT EXISTS (SELECT 1 FROM objects WHERE short_code = ? AND id <> ?)';
    await run(`INSERT INTO objects (id, name, description, created_at, archived_at, cover_image, color, nfc_written_at, icon, short_code)
      VALUES (?, ?, ?, ?, ?, ?, ?, CASE WHEN ? IS NOT NULL AND ${keeps} THEN ? END, ?, CASE WHEN ${keeps} THEN ? END)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, created_at=excluded.created_at, archived_at=excluded.archived_at, cover_image=excluded.cover_image, color=excluded.color,
        nfc_written_at=CASE WHEN ? IS NOT NULL AND ? = objects.short_code THEN COALESCE(excluded.nfc_written_at, objects.nfc_written_at) ELSE objects.nfc_written_at END,
        icon=COALESCE(excluded.icon, objects.icon), short_code=COALESCE(objects.short_code, excluded.short_code)`,
    object.id, object.name, object.description, object.created_at, object.archived_at, object.cover_image, object.color,
    code, code, object.id, object.nfc_written_at ?? null, object.icon ?? null, code, object.id, code,
    code, code);
  }
  for (const event of events) await run(`INSERT INTO events (id, object_id, title, description, created_at, type, event_date, photo, document_file, document_name, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET object_id=excluded.object_id, title=excluded.title, description=excluded.description, created_at=excluded.created_at, type=excluded.type, event_date=excluded.event_date, photo=excluded.photo, document_file=excluded.document_file, document_name=excluded.document_name, resolved_at=CASE WHEN excluded.type <> 'issue' THEN NULL ELSE COALESCE(excluded.resolved_at, events.resolved_at) END`, event.id, event.object_id, event.title, event.description, event.created_at, event.type, event.event_date, event.photo, event.document_file, event.document_name, event.resolved_at ?? null);
  if (profileName !== null) await run('INSERT INTO local_profile (id, name) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name', profileName);
}
