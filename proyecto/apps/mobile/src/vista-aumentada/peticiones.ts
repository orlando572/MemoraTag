// Pide los datos de los QR a la vista. Puro (el reloj y la carga se inyectan), así se puede probar.
//  - Cada código se pide una vez por sesión de la vista; una respuesta definitiva no se vuelve a pedir.
//  - Los códigos que aparecen con pocas imágenes de diferencia van en una sola petición.
//  - El código se marca como respondido en cuanto llega la respuesta, así no se pide dos veces.
//  - Las respuestas provisionales (sin red, error) se muestran y se reintentan con espera creciente, solo mientras el código se vea.

/** Ventana que junta los códigos de varias imágenes en una petición. */
export const VENTANA_LOTE_MS = 120;
/** Esperas antes de volver a pedir tras una respuesta provisional; la última se repite. */
export const REINTENTOS_MS = [1000, 2000, 4000, 8000, 15000];

export type Reloj = { ahora: () => number; programar: (fn: () => void, ms: number) => unknown; cancelar: (id: unknown) => void };

const relojReal: Reloj = {
  ahora: () => Date.now(),
  programar: (fn, ms) => setTimeout(fn, ms),
  cancelar: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export type PeticionesTarjetas = {
  /** Códigos a la vista ahora; solo se piden los que hace falta. */
  querer: (ids: string[]) => void;
  /** Detiene todo (la vista se cerró): las respuestas tardías se descartan. */
  detener: () => void;
};

export function crearPeticionesTarjetas<T>(
  cargar: (ids: string[]) => Promise<Map<string, T>>,
  entregar: (encontradas: Map<string, T>) => void,
  esProvisional: (valor: T) => boolean,
  reloj: Reloj = relojReal,
): PeticionesTarjetas {
  const respondidos = new Set<string>();
  const enCurso = new Set<string>();
  const enCola = new Set<string>();
  const reintentos = new Map<string, { en: number; intentos: number }>();
  let temporizador: unknown = null;
  let activo = true;

  async function enviar() {
    temporizador = null;
    const ids = [...enCola];
    enCola.clear();
    if (!activo || !ids.length) return;
    ids.forEach((id) => enCurso.add(id));
    const encontradas = await cargar(ids).catch(() => null);
    ids.forEach((id) => enCurso.delete(id));
    if (!activo) return;
    const ahora = reloj.ahora();
    for (const id of ids) {
      const valor = encontradas?.get(id);
      if (valor !== undefined && !esProvisional(valor)) { respondidos.add(id); reintentos.delete(id); continue; }
      const intentos = (reintentos.get(id)?.intentos ?? 0) + 1;
      reintentos.set(id, { en: ahora + REINTENTOS_MS[Math.min(intentos, REINTENTOS_MS.length) - 1], intentos });
    }
    if (encontradas?.size) entregar(encontradas);
  }

  return {
    querer(ids) {
      if (!activo) return;
      const ahora = reloj.ahora();
      let nuevos = false;
      for (const id of ids) {
        if (respondidos.has(id) || enCurso.has(id) || enCola.has(id)) continue;
        const espera = reintentos.get(id);
        if (espera && espera.en > ahora) continue;
        enCola.add(id);
        nuevos = true;
      }
      if (nuevos && temporizador === null) temporizador = reloj.programar(() => void enviar(), VENTANA_LOTE_MS);
    },
    detener() {
      activo = false;
      if (temporizador !== null) reloj.cancelar(temporizador);
      temporizador = null;
    },
  };
}
