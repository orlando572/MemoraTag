// Evita que las tarjetas se tapen entre sí o tapen un QR: elige el mejor lado y luego las aparta. Puro.
import type { Medida } from './geometria.ts';

export type Caja = { id: string; x: number; y: number; width: number; height: number; fija?: boolean };
/** Desplazamiento de una tarjeta; `lugar`, `rx` y `ry` recuerdan su sitio y el empuje entre imágenes. */
export type Desplazamiento = { dx: number; dy: number; lugar?: Lugar; rx?: number; ry?: number };

export type OpcionesSeparacion = { hueco?: number; iteraciones?: number; decaimiento?: number; margen?: number };

/**
 * Aparta las cajas que se pisan. Parte del desplazamiento anterior (reducido por `decaimiento`), así las
 * tarjetas no saltan y vuelven poco a poco a su etiqueta. Las fijas (la enfocada) no se mueven.
 */
export function separar(cajas: Caja[], anteriores: Map<string, Desplazamiento>, vista: Medida, { hueco = 6, iteraciones = 40, decaimiento = 0.9, margen = 4 }: OpcionesSeparacion = {}): Map<string, Desplazamiento> {
  const desp = new Map(cajas.map((c) => { const p = c.fija ? undefined : anteriores.get(c.id); return [c.id, { dx: (p?.dx ?? 0) * decaimiento, dy: (p?.dy ?? 0) * decaimiento }]; }));
  const rect = (c: Caja) => { const d = desp.get(c.id)!; return { x: c.x + d.dx, y: c.y + d.dy, w: c.width, h: c.height }; };
  for (let it = 0; it < iteraciones; it++) {
    let movida = false;
    for (let i = 0; i < cajas.length; i++) {
      for (let j = i + 1; j < cajas.length; j++) {
        const a = cajas[i], b = cajas[j];
        if (a.fija && b.fija) continue;
        const ra = rect(a), rb = rect(b);
        const ox = Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x) + hueco;
        const oy = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y) + hueco;
        if (ox <= 0 || oy <= 0) continue;
        movida = true;
        // Se empuja por el eje que necesita menos movimiento, alejando una de otra.
        const horizontal = ox < oy;
        const signo = horizontal ? (ra.x + ra.w / 2 <= rb.x + rb.w / 2 ? -1 : 1) : (ra.y + ra.h / 2 <= rb.y + rb.h / 2 ? -1 : 1);
        const cantidad = horizontal ? ox : oy;
        const parteA = a.fija ? 0 : b.fija ? 1 : 0.5;
        const da = desp.get(a.id)!, db = desp.get(b.id)!;
        if (horizontal) { da.dx += signo * cantidad * parteA; db.dx -= signo * cantidad * (1 - parteA); }
        else { da.dy += signo * cantidad * parteA; db.dy -= signo * cantidad * (1 - parteA); }
      }
    }
    // En cada pasada se mantienen dentro de la pantalla.
    for (const c of cajas) {
      if (c.fija) continue;
      const d = desp.get(c.id)!;
      const r = rect(c);
      if (r.x < margen) d.dx += margen - r.x;
      if (r.x + r.w > vista.width - margen) d.dx -= r.x + r.w - (vista.width - margen);
      if (r.y < margen) d.dy += margen - r.y;
      if (r.y + r.h > vista.height - margen) d.dy -= r.y + r.h - (vista.height - margen);
    }
    if (!movida) break;
  }
  return desp;
}

/** Dónde va una tarjeta pequeña respecto a su QR: su lado habitual, el opuesto, izquierda o derecha. */
export type Lugar = 0 | 1 | 2 | 3;
/** Coste extra de cada lugar (en áreas de tarjeta): se prefiere el habitual y luego el opuesto. */
const COSTE_LUGAR = [0, 0.08, 0.14, 0.14];
/** Premio por quedarse en el lugar anterior, para que no salte de un lado a otro. */
const BONO_MANTENER = 0.25;

const areaSolapada = (a: Caja, b: Caja) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Los cuatro lugares de `tarjeta` alrededor de `codigo`, como desplazamientos desde donde está ahora. */
export function desplazamientosLugar(tarjeta: Caja, codigo: Caja, debajo: boolean, hueco = 6): Desplazamiento[] {
  const lado = { dy: codigo.y + codigo.height / 2 - tarjeta.height / 2 - tarjeta.y };
  const opuesto = debajo ? codigo.y - hueco - tarjeta.height - tarjeta.y : codigo.y + codigo.height + hueco - tarjeta.y;
  return [
    { dx: 0, dy: 0 },
    { dx: 0, dy: opuesto },
    { dx: codigo.x - hueco - tarjeta.width - tarjeta.x, ...lado },
    { dx: codigo.x + codigo.width + hueco - tarjeta.x, ...lado },
  ];
}

/**
 * Elige para cada tarjeta libre el lugar alrededor de su QR que menos tape (otras tarjetas, cualquier QR y el
 * borde de la pantalla). Las fijas y los QR no se mueven. Dos pasadas; se conserva el lugar anterior si no hay uno claramente mejor.
 */
export function colocarTarjetas(tarjetas: Caja[], codigos: Map<string, Caja>, debajo: (id: string) => boolean, anteriores: Map<string, Desplazamiento>, vista: Medida, hueco = 6): Map<string, Desplazamiento> {
  const elegidos = new Map<string, Desplazamiento>();
  const colocada = (c: Caja): Caja => { const d = elegidos.get(c.id); return d ? { ...c, x: c.x + d.dx, y: c.y + d.dy } : c; };
  const libres = tarjetas.filter((c) => !c.fija).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const c of tarjetas) if (c.fija) elegidos.set(c.id, { dx: 0, dy: 0 });
  for (let pasada = 0; pasada < 2; pasada++) {
    for (const c of libres) {
      const codigo = codigos.get(c.id);
      if (!codigo) { elegidos.set(c.id, { dx: 0, dy: 0, lugar: 0 }); continue; }
      const area = c.width * c.height || 1;
      const mantener = anteriores.get(c.id)?.lugar ?? 0;
      const otras = tarjetas.filter((o) => o.id !== c.id && (o.fija || elegidos.has(o.id))).map(colocada);
      let mejor: Desplazamiento | null = null, mejorCoste = Infinity;
      desplazamientosLugar(c, codigo, debajo(c.id), hueco).forEach((d, i) => {
        const r = { ...c, x: c.x + d.dx, y: c.y + d.dy };
        const enPantalla = areaSolapada(r, { id: '', x: 0, y: 0, width: vista.width, height: vista.height });
        let coste = (area - enPantalla) * 3 + COSTE_LUGAR[i] * area - (i === mantener ? BONO_MANTENER * area : 0);
        for (const otra of otras) coste += areaSolapada(r, otra);
        for (const q of codigos.values()) coste += areaSolapada(r, q) * 2;
        if (coste < mejorCoste) { mejorCoste = coste; mejor = { ...d, lugar: i as Lugar }; }
      });
      elegidos.set(c.id, mejor!);
    }
  }
  return elegidos;
}
