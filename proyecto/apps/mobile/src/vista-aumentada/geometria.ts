// Geometría básica: de las esquinas de un QR (en la foto o la cámara) a posiciones en pantalla. Puro.
// `x`, `y`, `width` y `height` se dejan en inglés porque son los mismos campos que usan React Native y Skia.
export type Punto = { x: number; y: number };
export type Medida = { width: number; height: number };
export type Rectangulo = { x: number; y: number; width: number; height: number };

/** La vista siempre es vertical: algunos teléfonos dan la medida de la foto sin rotar, así que se gira. */
export function medidaVertical(medida: Medida): Medida {
  return medida.width > medida.height ? { width: medida.height, height: medida.width } : medida;
}

/** Pasa un punto de una imagen mostrada con «cover» (centrada y recortada) a coordenadas de la vista. */
export function fotoAPantalla(punto: Punto, imagen: Medida, vista: Medida): Punto {
  const escala = Math.max(vista.width / imagen.width, vista.height / imagen.height);
  return { x: punto.x * escala + (vista.width - imagen.width * escala) / 2, y: punto.y * escala + (vista.height - imagen.height * escala) / 2 };
}

/** Centro y lado (media de los cuatro lados) de un QR a partir de sus esquinas. */
export function cuadroDe(esquinas: Punto[]): { centro: Punto; lado: number } {
  const n = esquinas.length;
  const centro = { x: esquinas.reduce((s, p) => s + p.x, 0) / n, y: esquinas.reduce((s, p) => s + p.y, 0) / n };
  let perimetro = 0;
  for (let i = 0; i < n; i++) perimetro += Math.hypot(esquinas[(i + 1) % n].x - esquinas[i].x, esquinas[(i + 1) % n].y - esquinas[i].y);
  return { centro, lado: perimetro / n };
}

export type Ancla = { clave: string; centro: Punto; lado: number; medida?: Medida };
export type Colocada = Rectangulo & { clave: string; debajo: boolean };

const seSolapan = (a: Rectangulo, b: Rectangulo, hueco: number) => a.x < b.x + b.width + hueco && b.x < a.x + a.width + hueco && a.y < b.y + b.height + hueco && b.y < a.y + a.height + hueco;
const limitar = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

/**
 * Colocación simple (tarjetas planas, de arriba abajo): encima de su QR, o debajo si no cabe, dentro de la
 * vista y bajando si pisa a una ya colocada. Cada ancla puede traer su propia medida.
 */
export function apilarTarjetas(anclas: Ancla[], tarjeta: Medida, vista: Medida, margen = 8, hueco = 6): Colocada[] {
  const colocadas: Colocada[] = [];
  for (const a of [...anclas].sort((p, q) => p.centro.y - q.centro.y || p.centro.x - q.centro.x)) {
    const medida = a.medida ?? tarjeta;
    const arriba = a.centro.y - a.lado / 2 - hueco - medida.height;
    const debajo = arriba < margen;
    const rect: Colocada = {
      clave: a.clave,
      debajo,
      width: medida.width,
      height: medida.height,
      x: limitar(a.centro.x - medida.width / 2, margen, vista.width - medida.width - margen),
      y: debajo ? a.centro.y + a.lado / 2 + hueco : arriba,
    };
    for (let intento = 0; intento < colocadas.length + 1; intento++) {
      const choque = colocadas.find((p) => seSolapan(rect, p, hueco));
      if (!choque) break;
      rect.y = choque.y + choque.height + hueco;
    }
    rect.y = limitar(rect.y, margen, vista.height - medida.height - margen);
    colocadas.push(rect);
  }
  return colocadas;
}
