import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aplicar, matrizTarjeta, ESCALA_COMPACTA, ESCALA_ENFOCADA, matrizTarjetaPlana, UNIDADES_SEPARACION, tocaTarjeta, invertir, multiplicar, esquinasProyectadas, cuadradoACuadro } from '../src/vista-aumentada/homografia.ts';

const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
const puntoCerca = (p, q, eps = 1e-6) => { cerca(p.x, q.x, eps); cerca(p.y, q.y, eps); };
const sinLimites = { minUnidades: 2, maxUnidades: 6, minPixeles: 0, maxPixeles: Infinity };

test('el cuadrado unidad va exactamente a las 4 esquinas del QR, también en perspectiva', () => {
  const cuadro = [{ x: 100, y: 100 }, { x: 220, y: 120 }, { x: 210, y: 260 }, { x: 90, y: 230 }];
  const m = cuadradoACuadro(cuadro);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([x, y], i) => puntoCerca(aplicar(m, { x, y }), cuadro[i]));
});

test('la inversa deshace la transformación', () => {
  const m = cuadradoACuadro([{ x: 10, y: 10 }, { x: 90, y: 20 }, { x: 80, y: 100 }, { x: 0, y: 90 }]);
  const id = multiplicar(m, invertir(m));
  [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => cerca(id[i] / id[8], v, 1e-9));
});

test('de frente, la tarjeta queda centrada encima del QR, con su separación', () => {
  const esquinas = [{ x: 150, y: 300 }, { x: 250, y: 300 }, { x: 250, y: 400 }, { x: 150, y: 400 }];
  const medida = { width: 200, height: 100 };
  const m = matrizTarjeta(esquinas, 100, medida, sinLimites);
  const [si, sd, id, ii] = esquinasProyectadas(m, medida);
  puntoCerca(si, { x: 100, y: 300 - UNIDADES_SEPARACION * 100 - 100 });
  puntoCerca(sd, { x: 300, y: 300 - UNIDADES_SEPARACION * 100 - 100 });
  puntoCerca(id, { x: 300, y: 300 - UNIDADES_SEPARACION * 100 });
  puntoCerca(ii, { x: 100, y: 300 - UNIDADES_SEPARACION * 100 });
});

test('en perspectiva, el borde de la tarjeta sigue la inclinación del QR', () => {
  // QR visto de lado: el borde derecho está más lejos (más corto).
  const esquinas = [{ x: 100, y: 300 }, { x: 180, y: 315 }, { x: 180, y: 375 }, { x: 100, y: 390 }];
  const medida = { width: 200, height: 100 };
  const m = matrizTarjeta(esquinas, 90, medida, ESCALA_ENFOCADA);
  const [si, sd, id, ii] = esquinasProyectadas(m, medida);
  const izquierda = ii.y - si.y;
  const derecha = id.y - sd.y;
  assert.ok(derecha < izquierda, 'el lado lejano de la tarjeta también es más corto');
  // Su borde inferior está en la recta que continúa el borde superior del QR (mismo plano).
  const pendiente = (315 - 300) / 80;
  assert.ok(Math.abs((id.y - ii.y) / (id.x - ii.x) - pendiente) < 0.1);
});

test('la tarjeta se puede leer: un QR pequeño no la deja diminuta', () => {
  const chico = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }];
  const medida = { width: 180, height: 60 };
  const [si, sd] = esquinasProyectadas(matrizTarjeta(chico, 20, medida, ESCALA_COMPACTA), medida);
  cerca(sd.x - si.x, 120, 1e-6); // 20 px × 6 unidades como máximo
  // A un metro, un QR de 5 cm mide unos 40 px: la pequeña llega a sus 165 px y la enfocada a 210.
  const metro = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }];
  const [m0, m1] = esquinasProyectadas(matrizTarjeta(metro, 40, medida, ESCALA_COMPACTA), medida);
  cerca(m1.x - m0.x, 165, 1e-6);
  const [f0, f1] = esquinasProyectadas(matrizTarjeta(metro, 40, medida, ESCALA_ENFOCADA), medida);
  cerca(f1.x - f0.x, 210, 1e-6);
  const grande = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const [a, b] = esquinasProyectadas(matrizTarjeta(grande, 100, medida, ESCALA_COMPACTA), medida);
  cerca(b.x - a.x, 170, 1e-6); // 100 px × 1,7 (sus unidades mínimas), dentro del máximo
  // De cerca no se dispara: con un QR de 150 px se queda en su máximo de 200 px (la enfocada, 235).
  const pegado = [{ x: 0, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 150 }, { x: 0, y: 150 }];
  const [c0, c1] = esquinasProyectadas(matrizTarjeta(pegado, 150, medida, ESCALA_COMPACTA), medida);
  cerca(c1.x - c0.x, 200, 1e-6);
  const [d0, d1] = esquinasProyectadas(matrizTarjeta(pegado, 150, medida, ESCALA_ENFOCADA), medida);
  cerca(d1.x - d0.x, 235, 1e-6);
});

test('si la tarjeta cruzara el horizonte del plano no se dibuja en perspectiva', () => {
  // Trapecio muy cerrado hacia abajo: la tarjeta (encima) cruzaría el horizonte del plano.
  const esquinas = [{ x: 140, y: 300 }, { x: 260, y: 300 }, { x: 205, y: 400 }, { x: 195, y: 400 }];
  assert.equal(matrizTarjeta(esquinas, 100, { width: 200, height: 100 }, ESCALA_ENFOCADA), null);
});

test('respaldo plano y toque sobre la tarjeta', () => {
  const medida = { width: 200, height: 100 };
  const m = matrizTarjetaPlana({ x: 200, y: 400 }, 100, medida, sinLimites);
  const [si, , id] = esquinasProyectadas(m, medida);
  puntoCerca(si, { x: 100, y: 400 - 50 - 15 - 100 });
  puntoCerca(id, { x: 300, y: 400 - 50 - 15 });
  assert.ok(tocaTarjeta(m, medida, { x: 200, y: 300 }));
  assert.ok(!tocaTarjeta(m, medida, { x: 200, y: 400 }));
});

test('las tarjetas pequeñas van debajo de su QR para que la enfocada no las tape', () => {
  const esquinas = [{ x: 150, y: 300 }, { x: 250, y: 300 }, { x: 250, y: 400 }, { x: 150, y: 400 }];
  const medida = { width: 200, height: 100 };
  const [si, , id] = esquinasProyectadas(matrizTarjeta(esquinas, 100, medida, { ...sinLimites, debajo: true }), medida);
  puntoCerca(si, { x: 100, y: 400 + UNIDADES_SEPARACION * 100 });
  puntoCerca(id, { x: 300, y: 400 + UNIDADES_SEPARACION * 100 + 100 });
  assert.equal(ESCALA_COMPACTA.debajo, true);
  assert.ok(!ESCALA_ENFOCADA.debajo);
});

test('en 3D la tarjeta se levanta de la etiqueta: su borde lejano se ve más grande y deja sombra', async () => {
  const { tarjetaEn3d, lentePara } = await import('../src/vista-aumentada/homografia.ts');
  const vista = { width: 400, height: 800 };
  // QR de frente, centrado: sin 3D la tarjeta sería un rectángulo perfecto.
  const esquinas = [{ x: 170, y: 370 }, { x: 230, y: 370 }, { x: 230, y: 430 }, { x: 170, y: 430 }];
  const medida = { width: 240, height: 124 };
  const r = tarjetaEn3d(esquinas, 60, medida, ESCALA_ENFOCADA, lentePara(vista));
  assert.ok(r);
  const [si, sd, id, ii] = r.tarjeta;
  assert.ok(sd.x - si.x > id.x - ii.x, 'el borde superior se acerca a la cámara');
  assert.ok(ii.y < 370, 'la tarjeta queda encima del QR');
  assert.equal(r.sombra.length, 4);
  // De frente, la sombra cae un poco a la derecha de la tarjeta.
  assert.ok(r.sombra[1].x > sd.x - (sd.x - si.x) * 0.2);
  const debajo = tarjetaEn3d(esquinas, 60, medida, ESCALA_COMPACTA, lentePara(vista));
  assert.ok(debajo.tarjeta[0].y > 430, 'las pequeñas van debajo');
  assert.ok(debajo.tarjeta[2].x - debajo.tarjeta[3].x > debajo.tarjeta[1].x - debajo.tarjeta[0].x, 'su borde inferior se acerca');
});
