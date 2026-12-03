// Convierte los códigos cortos a la vista en tarjetas: primero busca en el teléfono y luego en la empresa.
import { companyCards } from '../company/api';
import { findObjectsByCodes, type MemoryObject } from '../storage';
import { tarjetaPara, esClaveAntigua, type ModeloTarjeta, type BusquedaLocal } from './tarjetas';

/** Lo que sabe el teléfono de un código, a partir de su fila en SQLite. */
function localDe(objeto: (MemoryObject & { archived_at: string | null }) | undefined): BusquedaLocal {
  if (!objeto) return { estado: 'ausente' };
  if (objeto.archived_at) return { estado: 'archivado' };
  const ultimoEvento = objeto.latest_event_title && objeto.latest_event_type && objeto.latest_event_date
    ? { tipo: objeto.latest_event_type, titulo: objeto.latest_event_title, fecha: objeto.latest_event_date } : null;
  return { estado: 'activo', id: objeto.id, nombre: objeto.name, color: objeto.color, icono: objeto.icon ?? null, portada: objeto.cover_image ?? null, incidenciasAbiertas: objeto.open_issues ?? 0, ultimoMantenimiento: objeto.last_maintenance ?? null, descripcion: objeto.description || null, ultimoEvento };
}

/** `claves` son códigos cortos (o claves antiguas, que no se buscan). Al teléfono se le pregunta una sola vez por todos. */
export async function cargarTarjetas(claves: string[]): Promise<Map<string, ModeloTarjeta>> {
  const codigos = claves.filter((c) => !esClaveAntigua(c));
  const filas = await findObjectsByCodes(codigos).catch(() => []);
  const porCodigo = new Map(filas.map((f) => [f.short_code, f]));
  const local = new Map(codigos.map((c) => [c, localDe(porCodigo.get(c))]));
  const faltan = codigos.filter((c) => local.get(c)!.estado === 'ausente');
  const empresa = faltan.length ? await companyCards(faltan) : ({ kind: 'none' } as const);
  return new Map(claves.map((c) => [c, tarjetaPara(c, local.get(c) ?? { estado: 'ausente' }, empresa)]));
}
