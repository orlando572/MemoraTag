// Qué muestra cada tarjeta y qué tamaño tiene. Puro: recibe lo que saben el teléfono y la empresa.
import type { EventType, InventoryStatus, ObjectCard } from '@memoratag/contracts';
import { inventoryStatuses } from '../company/status.ts';
import { objectIcon } from '../objects/icons.ts';
import { LEGACY_QR_MESSAGE, readTag } from '../tag.ts';
import { dayOf, relativeDate } from '../ui/format.ts';

/** Último evento; `fecha` es un día local (personal) o una marca de tiempo (empresa). */
export type UltimoEvento = { tipo: EventType; titulo: string; fecha: string };
/** Datos extra que solo muestra la tarjeta enfocada, y solo si existen. */
export type DetallesTarjeta = { color?: string | null; icono?: string | null; portada?: string | null; fotoActualizada?: string | null; descripcion?: string | null; codigo?: string | null; categoria?: string | null; ubicacion?: string | null; responsable?: string | null; ultimoEvento?: UltimoEvento | null };

/** Por qué un QR lleva un aviso en vez de tarjeta; `sinConexion` y `error` son provisionales (se vuelve a pedir). */
export type MotivoNeutro = 'archivado' | 'desconocido' | 'sinConexion' | 'error' | 'antigua';

// `clave` identifica el QR a la vista (su código corto); `id` es el del objeto.
export type ModeloTarjeta =
  | ({ tipo: 'personal'; clave: string; id: string; nombre: string; incidenciasAbiertas: number; ultimoMantenimiento: string | null } & DetallesTarjeta)
  | ({ tipo: 'empresa'; clave: string; id: string; nombre: string; nombreEmpresa: string | null; estado: InventoryStatus; incidenciasAbiertas: number; ultimoMantenimiento: string | null; organizacionId: string } & DetallesTarjeta)
  | { tipo: 'neutro'; clave: string; motivo: MotivoNeutro };
/** Una tarjeta con objeto (no un aviso). */
export type TarjetaObjeto = Exclude<ModeloTarjeta, { tipo: 'neutro' }>;

/** Lo que sabe el teléfono de un código corto. */
export type BusquedaLocal = ({ estado: 'activo'; id: string; nombre: string; incidenciasAbiertas: number; ultimoMantenimiento: string | null } & DetallesTarjeta) | { estado: 'archivado' } | { estado: 'ausente' };
/** Respuesta de la empresa para los códigos que no están en el teléfono (la usa `company/api.ts`, por eso sigue en inglés). */
export type CompanyLookup = { kind: 'ok'; cards: ObjectCard[] } | { kind: 'none' } | { kind: 'offline' } | { kind: 'error' };

export const MAX_CODIGOS = 20;

export type CodigoEncontrado<T> = { id: string; codigo: T };

// Las etiquetas antiguas (memoratag://objeto/<id>) llevan una clave propia para mostrar «Etiqueta antigua».
const PREFIJO_ANTIGUA = 'legacy:';
export const esClaveAntigua = (clave: string) => clave.startsWith(PREFIJO_ANTIGUA);

/** Códigos de MemoraTag de una imagen, uno por etiqueta. Los QR ajenos se descartan. */
export function codigosMemoraTag<T extends { data: string }>(codigos: T[]): CodigoEncontrado<T>[] {
  const vistos = new Set<string>();
  const encontrados: CodigoEncontrado<T>[] = [];
  for (const codigo of codigos) {
    const contenido = readTag(codigo.data);
    const id = contenido.kind === 'code' ? contenido.code : contenido.kind === 'legacy' ? `${PREFIJO_ANTIGUA}${codigo.data.trim()}` : null;
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    encontrados.push({ id, codigo });
  }
  return encontrados.slice(0, MAX_CODIGOS);
}

/** Nombre de la empresa en sus tarjetas; null si no se conoce. */
export const etiquetaEmpresa = (nombreOrganizacion: string | null | undefined) => nombreOrganizacion?.trim() || null;

/** Gana el teléfono; la empresa solo se usa para los códigos que el teléfono no conoce. */
export function tarjetaPara(clave: string, local: BusquedaLocal, empresa: CompanyLookup): ModeloTarjeta {
  if (esClaveAntigua(clave)) return { tipo: 'neutro', clave, motivo: 'antigua' };
  if (local.estado === 'activo') {
    const { estado: _estado, ...datos } = local;
    return { tipo: 'personal', clave, ...datos };
  }
  if (local.estado === 'archivado') return { tipo: 'neutro', clave, motivo: 'archivado' };
  if (empresa.kind === 'offline') return { tipo: 'neutro', clave, motivo: 'sinConexion' };
  // Un fallo del servidor no dice nada del código: no es «desconocido», hay que volver a pedirlo.
  if (empresa.kind === 'error') return { tipo: 'neutro', clave, motivo: 'error' };
  const t = empresa.kind === 'ok' ? empresa.cards.find((c) => c.short_code === clave) : undefined;
  if (!t) return { tipo: 'neutro', clave, motivo: 'desconocido' };
  return {
    tipo: 'empresa', clave, id: t.id, nombre: t.name, color: t.color ?? null, fotoActualizada: t.photo_updated_at ?? null, nombreEmpresa: etiquetaEmpresa(t.organization_name), estado: t.status, incidenciasAbiertas: t.open_incidents,
    ultimoMantenimiento: t.last_maintenance_at, organizacionId: t.organization_id,
    codigo: t.internal_code ?? null, categoria: t.category ?? null, ubicacion: t.location ?? null, responsable: t.assignee ?? null,
    ultimoEvento: t.last_event ? { tipo: t.last_event.type, titulo: t.last_event.title, fecha: t.last_event.date } : null,
  };
}

export function textoIncidencias(n: number) {
  if (n === 0) return 'Sin incidencias';
  return n === 1 ? '1 incidencia' : `${n} incidencias`;
}

/** Último mantenimiento como fecha relativa corta; acepta un día local o una marca de tiempo. */
export function textoMantenimiento(valor: string | null, hoy: Date = new Date()) {
  if (!valor) return 'Sin mantenimientos';
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : dayOf(valor);
  return `Mantenimiento: ${relativeDate(dia, hoy).toLowerCase()}`;
}

export const etiquetaEstado = (estado: InventoryStatus) => inventoryStatuses[estado].label;

/** Texto del aviso; null para códigos desconocidos (aviso sin texto). */
export function textoNeutro(motivo: MotivoNeutro) {
  return { archivado: 'Archivado', sinConexion: 'Sin conexión', error: 'Error al cargar', antigua: 'Etiqueta antigua', desconocido: null }[motivo];
}

/** Si la tarjeta es solo una respuesta provisional (sin red, error del servidor) que hay que volver a pedir. */
export const esTarjetaProvisional = (t: ModeloTarjeta) => t.tipo === 'neutro' && (t.motivo === 'sinConexion' || t.motivo === 'error');

/** Descripción de la tarjeta para el lector de pantalla. */
export function etiquetaTarjeta(t: ModeloTarjeta, hoy: Date = new Date()) {
  if (t.tipo === 'neutro') return t.motivo === 'desconocido' ? 'Código de MemoraTag no encontrado' : t.motivo === 'antigua' ? LEGACY_QR_MESSAGE : `Objeto: ${textoNeutro(t.motivo)}`;
  const partes = [t.nombre, textoIncidencias(t.incidenciasAbiertas), textoMantenimiento(t.ultimoMantenimiento, hoy)];
  if (t.tipo === 'empresa') partes.splice(1, 0, t.nombreEmpresa ?? '', etiquetaEstado(t.estado));
  return partes.filter(Boolean).join('. ');
}

/** Día relativo en minúsculas («hoy», «hace 3 días»). */
const cuando = (valor: string, hoy: Date) => relativeDate(/^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : dayOf(valor), hoy).toLowerCase();

type Icono = ReturnType<typeof objectIcon>;
/** Tonos de las insignias: los mismos nombres que el `Badge` de la app. */
export type TonoInsignia = 'danger' | 'success' | 'warning' | 'neutral';
/** Insignia como el `Badge` de la app: incidencias y estado de inventario. */
export type Insignia = { tono: TonoInsignia; icono: Icono; texto: string };
/** Fila de detalle con su icono (ubicación, responsable…); solo en la tarjeta enfocada. */
export type FilaTarjeta = { icono: Icono; texto: string; tono?: 'warning' };
export type ContenidoTarjeta = { etiqueta: string | null; nombre: string; icono: Icono; color: string | null; insignias: Insignia[]; filas: FilaTarjeta[]; nota: string | null };

const MAX_FILAS = 5;
const tonoEstado: Record<InventoryStatus, TonoInsignia> = { in_use: 'success', in_repair: 'warning', retired: 'neutral' };

/**
 * Contenido de la tarjeta. La pequeña: icono, nombre y solo lo que pide atención. La enfocada añade el estado,
 * «Sin incidencias», cada detalle que tenga (una fila cada uno) y la descripción.
 */
export function contenidoTarjeta(t: TarjetaObjeto, grande: boolean, hoy: Date = new Date()): ContenidoTarjeta {
  const limpio = (texto: string | null | undefined) => (texto && texto.trim() ? texto.trim() : null);
  const insignias: Insignia[] = [];
  if (t.tipo === 'empresa' && (grande || t.estado !== 'in_use')) insignias.push({ tono: tonoEstado[t.estado], icono: inventoryStatuses[t.estado].icon, texto: etiquetaEstado(t.estado) });
  if (t.incidenciasAbiertas > 0) insignias.push({ tono: 'danger', icono: 'alert-circle', texto: textoIncidencias(t.incidenciasAbiertas) });
  else if (grande) insignias.push({ tono: 'success', icono: 'checkmark-circle', texto: 'Sin incidencias' });
  const filas: FilaTarjeta[] = [];
  if (grande) {
    const agregar = (icono: Icono, texto: string | null | undefined, tono?: 'warning') => { const valor = limpio(texto); if (valor) filas.push(tono ? { icono, texto: valor, tono } : { icono, texto: valor }); };
    if (t.ultimoEvento) agregar('time-outline', `${t.ultimoEvento.titulo} · ${cuando(t.ultimoEvento.fecha, hoy)}`);
    // En ámbar si hay mantenimiento, como en la ficha del objeto.
    if (t.ultimoMantenimiento) agregar('build-outline', `Mantenimiento ${cuando(t.ultimoMantenimiento, hoy)}`, 'warning');
    else agregar('build-outline', 'Sin mantenimientos');
    agregar('location-outline', t.ubicacion);
    agregar('person-outline', t.responsable);
    agregar('pricetag-outline', t.categoria);
  }
  // El código interno va junto al nombre de la empresa, así no ocupa una fila.
  const etiqueta = t.tipo === 'empresa' ? [t.nombreEmpresa, grande ? limpio(t.codigo) : null].filter(Boolean).join(' · ') || null : null;
  return {
    etiqueta,
    nombre: t.nombre.trim(),
    // Los objetos de empresa usan el mismo icono que en su lista (adivinado por el nombre).
    icono: objectIcon(t.tipo === 'empresa' ? null : t.icono, t.nombre),
    color: t.color ?? null,
    insignias,
    filas: filas.slice(0, MAX_FILAS),
    nota: grande ? limpio(t.descripcion) : null,
  };
}

/** Medidas de la tarjeta en sus propios píxeles; `CapaTarjetas` dibuja exactamente estas cajas. */
export const TARJETA = {
  margen: 14,
  ancho: { grande: 304, pequena: 248 },
  icono: { grande: 48, pequena: 40 },
  insignia: { grande: 28, pequena: 26 },
  fila: 24,
  lineaNota: 19,
  pie: 22,
  hueco: 10,
} as const;
/** Caracteres de la descripción que caben en una línea (usa hasta dos). */
const CARACTERES_LINEA_NOTA = 38;

export type DisposicionTarjeta = { width: number; height: number; icono: number; insigniasY: number | null; altoInsignia: number; divisorY: number | null; filasY: number; notaY: number; lineasNota: number; lineaPieY: number | null; pieY: number | null };

/** Dónde va cada parte de la tarjeta y su tamaño total. */
export function disposicionTarjeta(contenido: ContenidoTarjeta, grande: boolean): DisposicionTarjeta {
  const tam = grande ? 'grande' : 'pequena';
  const icono = TARJETA.icono[tam];
  const altoInsignia = TARJETA.insignia[tam];
  let y = TARJETA.margen + icono;
  // Una tarjeta pequeña sin nada que avisar es solo su icono y su nombre.
  const insigniasY = contenido.insignias.length ? y + TARJETA.hueco : null;
  if (insigniasY !== null) y = insigniasY + altoInsignia;
  let divisorY: number | null = null;
  const lineasNota = contenido.nota ? (contenido.nota.length > CARACTERES_LINEA_NOTA ? 2 : 1) : 0;
  if (grande && (contenido.filas.length || lineasNota)) {
    divisorY = y + TARJETA.hueco + 2;
    y = divisorY + TARJETA.hueco;
  }
  const filasY = y;
  y += contenido.filas.length * TARJETA.fila;
  const notaY = y + (lineasNota ? 4 : 0);
  y = notaY + lineasNota * TARJETA.lineaNota;
  // La enfocada termina con una línea fina y «Abrir ›».
  const lineaPieY = grande ? y + TARJETA.hueco : null;
  const pieY = lineaPieY !== null ? lineaPieY + 8 : null;
  if (pieY !== null) y = pieY + TARJETA.pie;
  return { width: TARJETA.ancho[tam], height: y + TARJETA.margen, icono, insigniasY, altoInsignia, divisorY, filasY, notaY, lineasNota, lineaPieY, pieY };
}
