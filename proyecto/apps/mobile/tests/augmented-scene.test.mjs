import assert from 'node:assert/strict';
import { test } from 'node:test';
import { construirEscena, codificarEscena, firma, CASILLA, suavizarEscena } from '../src/vista-aumentada/escena.ts';
import { matrizCuadro, aplicar } from '../src/vista-aumentada/homografia.ts';

const vista = { width: 400, height: 800 };
const medidas = { enfocada: { width: 240, height: 124 }, compacta: { width: 190, height: 70 } };
const medidaDe = (_t, grande) => (grande ? medidas.enfocada : medidas.compacta);
const cuadrado = (cx, cy, s = 60) => { const h = s / 2; return [{ x: cx - h, y: cy - h }, { x: cx + h, y: cy - h }, { x: cx + h, y: cy + h }, { x: cx - h, y: cy + h }]; };
const ancla = (clave, cx, cy, s = 60) => ({ clave, esquinas: cuadrado(cx, cy, s), centro: { x: cx, y: cy }, lado: s });
const tarjeta = (id) => ({ tipo: 'personal', id, nombre: id, incidenciasAbiertas: 0, ultimoMantenimiento: null });
const caja = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };
const solapan = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

test('cuatro QR juntos: las tarjetas no se pisan ni tapan códigos, y la enfocada no se mueve', () => {
  // Etiquetas de 40 px separadas 45 px: las tarjetas pequeñas (95 px) chocarían.
  const anclas = [ancla('a', 155, 400, 40), ancla('b', 200, 400, 40), ancla('c', 245, 400, 40), ancla('d', 200, 450, 40)];
  const tarjetas = new Map(anclas.map((a) => [a.clave, tarjeta(a.clave)]));
  let previos = new Map();
  let escena;
  for (let i = 0; i < 4; i++) { escena = construirEscena(anclas, tarjetas, (k) => k === 'b', previos, vista, medidaDe); previos = escena.desplazamientos; }
  const cajas = escena.elementos.map((e) => caja(e.esquinas));
  const codigos = escena.elementos.map((e) => caja(e.qr));
  cajas.forEach((b, i) => codigos.forEach((q, j) => assert.ok(!solapan(b, q), `la tarjeta ${i} tapa el QR ${j}`)));
  for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) assert.ok(!solapan(cajas[i], cajas[j]), `${i}-${j}`);
  assert.deepEqual(escena.desplazamientos.get('b'), { dx: 0, dy: 0 });
  assert.ok(escena.elementos.some((e) => e.linea), 'una tarjeta apartada lleva línea a su QR');
});

test('un código sin datos de objeto solo tiene marco, sin tarjeta', () => {
  const { elementos } = construirEscena([ancla('x', 200, 400)], new Map(), () => false, new Map(), vista, medidaDe);
  assert.equal(elementos[0].tarjeta, null);
  assert.equal(codificarEscena(elementos).x[CASILLA.conTarjeta], 0);
});

test('la escena se codifica y la matriz vuelve a dibujar la tarjeta en sus esquinas', () => {
  const { elementos } = construirEscena([ancla('a', 200, 400)], new Map([['a', tarjeta('a')]]), () => true, new Map(), vista, medidaDe);
  const v = codificarEscena(elementos).a;
  const m = matrizCuadro(v, CASILLA.tarjeta, medidas.enfocada);
  const p = aplicar(m, { x: medidas.enfocada.width, y: medidas.enfocada.height });
  assert.ok(Math.abs(p.x - v[CASILLA.tarjeta + 4]) < 1e-6 && Math.abs(p.y - v[CASILLA.tarjeta + 5]) < 1e-6);
});

test('el suavizado avanza hacia el destino; lo nuevo aparece en su sitio', () => {
  const destino = { a: new Array(CASILLA.largo).fill(10) };
  destino.a[CASILLA.conTarjeta] = 1;
  const previa = { a: new Array(CASILLA.largo).fill(0) };
  previa.a[CASILLA.conTarjeta] = 1;
  assert.equal(suavizarEscena(previa, destino, 0.5).a[0], 5);
  assert.equal(suavizarEscena({}, destino, 0.5).a[0], 10);
  previa.a[CASILLA.conTarjeta] = 0; // la tarjeta acaba de aparecer: no viene volando desde (0,0)
  assert.equal(suavizarEscena(previa, destino, 0.5).a[8], 10);
});

test('la escena quieta deja de cambiar: suavizarEscena devuelve el mismo objeto', () => {
  const destino = { a: [10, 0, 0] };
  const asentada = { a: [10.01, 0, 0] };
  assert.equal(suavizarEscena(asentada, destino, 0.5), asentada);
  assert.notEqual(suavizarEscena({ a: [0, 0, 0] }, destino, 0.5), destino);
  assert.notEqual(suavizarEscena({ ...asentada, b: [1] }, destino, 0.5).b, [1]);
});

test('con lente, la escena lleva sombra de cada tarjeta', async () => {
  const { lentePara } = await import('../src/vista-aumentada/homografia.ts');
  const { elementos } = construirEscena([ancla('a', 200, 400)], new Map([['a', tarjeta('a')]]), () => true, new Map(), vista, medidaDe, lentePara(vista));
  const v = codificarEscena(elementos).a;
  assert.equal(v[CASILLA.conSombra], 1);
  assert.equal(v.length, CASILLA.largo);
});

test('al agrandarse una tarjeta salta a su sitio nuevo: la cara grande nunca se estira sobre la pequeña', () => {
  const previa = { a: new Array(CASILLA.largo).fill(0) };
  previa.a[CASILLA.conTarjeta] = 1;
  const destino = { a: new Array(CASILLA.largo).fill(50) };
  destino.a[CASILLA.conTarjeta] = 1;
  destino.a[CASILLA.grande] = 1;
  const siguiente = suavizarEscena(previa, destino, 0.2).a;
  assert.equal(siguiente[CASILLA.tarjeta], 50);
  assert.equal(siguiente[CASILLA.sombra], 50);
  assert.equal(siguiente[CASILLA.grande], 1);
  assert.equal(siguiente[CASILLA.qr], 10); // el marco del QR sigue deslizándose
});

test('tras cambiar de tamaño la animación avanza de 0 a 1 y luego la escena se queda quieta', () => {
  const destino = { a: new Array(CASILLA.largo).fill(0) };
  destino.a[CASILLA.conTarjeta] = 1; destino.a[CASILLA.grande] = 1; destino.a[CASILLA.crecer] = 1;
  const antes = { a: destino.a.slice() };
  antes.a[CASILLA.grande] = 0;
  let s = suavizarEscena(antes, destino, 0.5, 0.4);
  assert.equal(s.a[CASILLA.crecer], 0);
  s = suavizarEscena(s, destino, 0.5, 0.4);
  assert.ok(Math.abs(s.a[CASILLA.crecer] - 0.4) < 1e-9);
  s = suavizarEscena(suavizarEscena(s, destino, 0.5, 0.4), destino, 0.5, 0.4);
  assert.equal(s.a[CASILLA.crecer], 1);
  assert.equal(suavizarEscena(s, destino, 0.5, 0.4), s);
});

test('la vista solo se vuelve a pintar si cambia algo, no por el orden en que la cámara entrega los códigos', () => {
  const tarjetas = new Map([['A', {}], ['B', {}]]);
  const a = { clave: 'A', grande: true }, b = { clave: 'B', grande: false }, c = { clave: 'C', grande: false };
  assert.equal(firma([a, b, c], tarjetas), firma([c, a, b], tarjetas));
  // Sí cambia si aparece un código, cambia la tarjeta grande o llegan sus datos.
  assert.notEqual(firma([a, b], tarjetas), firma([a, b, c], tarjetas));
  assert.notEqual(firma([a, b], tarjetas), firma([{ ...a, grande: false }, { ...b, grande: true }], tarjetas));
  assert.notEqual(firma([a, b, c], tarjetas), firma([a, b, c], new Map([...tarjetas, ['C', {}]])));
});
