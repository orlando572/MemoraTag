// Mensaje de la barra sobre «Pausa» / «Seguir en vivo». Se muestra uno solo: primero un error, luego un aviso
// sobre los códigos a la vista y por último el estado. Puro.
import type { MotivoNeutro } from './tarjetas.ts';

/** Nombres de iconos de Ionicons (por eso en inglés). */
export type IconoEstado = 'scan-outline' | 'albums-outline' | 'pause-circle-outline' | 'alert-circle-outline' | 'cloud-offline-outline' | 'help-circle-outline' | 'archive-outline';
export type EstadoBarra = { tono: 'info' | 'aviso' | 'error'; icono: IconoEstado; titulo: string; pista: string };

export type DatosEstado = {
  enPausa: boolean;
  /** QR a la vista con tarjeta de objeto. */
  objetos: number;
  /** QR a la vista con aviso, por motivo. */
  neutros: Partial<Record<MotivoNeutro, number>>;
  /** Error que se muestra antes que nada (por ejemplo, no se pudo congelar la imagen). */
  problema?: string | null;
};

const textoObjetos = (n: number) => (n === 1 ? 'Objeto encontrado' : `${n} objetos encontrados`);

export function estadoBarra({ enPausa, objetos, neutros, problema }: DatosEstado): EstadoBarra {
  if (problema) return { tono: 'error', icono: 'alert-circle-outline', titulo: problema, pista: 'Vuelve a intentarlo.' };
  // Avisos de los códigos sin tarjeta; las etiquetas antiguas primero, porque hay que reimprimirlas.
  if (neutros.antigua) return { tono: 'aviso', icono: 'alert-circle-outline', titulo: neutros.antigua === 1 ? 'Etiqueta antigua' : `${neutros.antigua} etiquetas antiguas`, pista: 'Reimprime su QR.' };
  if (neutros.sinConexion) return { tono: 'aviso', icono: 'cloud-offline-outline', titulo: 'Sin conexión', pista: 'No se ven los objetos de la empresa.' };
  if (neutros.error) return { tono: 'aviso', icono: 'alert-circle-outline', titulo: 'No se pudieron cargar los datos', pista: 'Se vuelve a intentar solo.' };
  if (!objetos && neutros.desconocido) return { tono: 'aviso', icono: 'help-circle-outline', titulo: 'Código no encontrado', pista: 'No está registrado.' };
  if (!objetos && neutros.archivado) return { tono: 'aviso', icono: 'archive-outline', titulo: 'Objeto archivado', pista: 'Restáuralo para verlo.' };

  const elegir = objetos === 1 ? 'Toca para abrirlo.' : 'Toca una tarjeta para ampliarla.';
  if (enPausa) return objetos
    ? { tono: 'info', icono: 'pause-circle-outline', titulo: `En pausa · ${textoObjetos(objetos)}`, pista: elegir }
    : { tono: 'info', icono: 'pause-circle-outline', titulo: 'En pausa', pista: 'Sin códigos en la imagen.' };
  if (!objetos) return { tono: 'info', icono: 'scan-outline', titulo: 'Buscando códigos QR…', pista: 'Apunta a las etiquetas.' };
  return { tono: 'info', icono: 'albums-outline', titulo: textoObjetos(objetos), pista: elegir };
}
