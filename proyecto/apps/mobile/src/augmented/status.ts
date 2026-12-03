// Message of the bar above «Pausa» / «Seguir en vivo». Pure, so it can be tested without a device.
// Only one message shows at a time: an error first, then a warning about the codes in sight, then the status.
import type { NeutralReason } from './cards.ts';

export type StatusIcon = 'scan-outline' | 'albums-outline' | 'pause-circle-outline' | 'alert-circle-outline' | 'cloud-offline-outline' | 'help-circle-outline' | 'archive-outline';
export type BarStatus = { tone: 'info' | 'warning' | 'error'; icon: StatusIcon; title: string; hint: string };

export type StatusInput = {
  paused: boolean;
  /** Codes in sight with an object card. */
  objects: number;
  /** Codes in sight with a neutral marker, by reason. */
  neutral: Partial<Record<NeutralReason, number>>;
  /** Error to show instead of anything else (e.g. the image could not be frozen). */
  problem?: string | null;
};

const objectsText = (n: number) => (n === 1 ? 'Objeto encontrado' : `${n} objetos encontrados`);

export function barStatus({ paused, objects, neutral, problem }: StatusInput): BarStatus {
  if (problem) return { tone: 'error', icon: 'alert-circle-outline', title: problem, hint: 'Vuelve a intentarlo.' };
  // Warnings explain codes that show no card; old labels matter most because they must be reprinted.
  if (neutral.legacy) return { tone: 'warning', icon: 'alert-circle-outline', title: neutral.legacy === 1 ? 'Etiqueta antigua' : `${neutral.legacy} etiquetas antiguas`, hint: 'Reimprime su QR.' };
  if (neutral.offline) return { tone: 'warning', icon: 'cloud-offline-outline', title: 'Sin conexión', hint: 'No se ven los objetos de la empresa.' };
  if (neutral.error) return { tone: 'warning', icon: 'alert-circle-outline', title: 'No se pudieron cargar los datos', hint: 'Se vuelve a intentar solo.' };
  if (!objects && neutral.unknown) return { tone: 'warning', icon: 'help-circle-outline', title: 'Código no encontrado', hint: 'No está registrado.' };
  if (!objects && neutral.archived) return { tone: 'warning', icon: 'archive-outline', title: 'Objeto archivado', hint: 'Restáuralo para verlo.' };

  const pick = objects === 1 ? 'Toca para abrirlo.' : 'Toca una tarjeta para ampliarla.';
  if (paused) return objects
    ? { tone: 'info', icon: 'pause-circle-outline', title: `En pausa · ${objectsText(objects)}`, hint: pick }
    : { tone: 'info', icon: 'pause-circle-outline', title: 'En pausa', hint: 'Sin códigos en la imagen.' };
  if (!objects) return { tone: 'info', icon: 'scan-outline', title: 'Buscando códigos QR…', hint: 'Apunta a las etiquetas.' };
  return { tone: 'info', icon: 'albums-outline', title: objectsText(objects), hint: pick };
}
