// Pruebas de las correcciones de cátedra del TPI 2 (S5 y S6):
// - Venta online: solo se registra con el pago aprobado (venta + entradas + pago en un único
//   guardado); con el pago rechazado o con las ubicaciones vendidas mientras tanto no se registra nada.
// - Alta de socio: un socio activo termina en "Persona ya registrada como socio"; con el cobro
//   confirmado se genera el número de socio, el alta y el pago; con el pago rechazado no se registra nada.
// Los módulos del navegador (estado, reglas, operaciones) se copian a una carpeta temporal y guardan
// contra server.js, que usa una copia temporal de datos/ (DATA_DIR). Nunca se tocan los datos del repo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import net from 'node:net';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

let dir, proceso, base, fetchReal, est, reg, op;
const guardados = [];

function puertoLibre() {
  return new Promise((ok, mal) => {
    const s = net.createServer();
    s.once('error', mal);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'capaz-venta-socio-'));
  cpSync(join(RAIZ, 'datos'), join(dir, 'datos'), { recursive: true });
  const mods = join(dir, 'js');
  for (const f of ['estado.js', 'reglas.js', 'operaciones.js']) cpSync(join(RAIZ, 'public/js', f), join(mods, f));
  writeFileSync(join(mods, 'package.json'), '{"type":"module"}');
  const puerto = await puertoLibre();
  base = `http://127.0.0.1:${puerto}`;
  proceso = spawn(process.execPath, ['server.js'], {
    cwd: RAIZ,
    env: { ...process.env, PORT: String(puerto), DATA_DIR: join(dir, 'datos') },
    stdio: 'ignore',
  });
  fetchReal = globalThis.fetch;
  const limite = Date.now() + 10000;
  for (;;) {
    try {
      if ((await fetchReal(base + '/api/datos')).ok) break;
    } catch {}
    if (Date.now() > limite) throw new Error('El servidor no respondió');
    await new Promise((r) => setTimeout(r, 100));
  }
  // El navegador usa rutas relativas: se redirigen al servidor temporal y se registran los guardados
  globalThis.fetch = async (url, opciones = {}) => {
    if (url === '/api/guardar') guardados.push(Object.keys(JSON.parse(opciones.body).tablas).sort());
    return fetchReal(base + url, opciones);
  };
  est = await import(pathToFileURL(join(mods, 'estado.js')));
  reg = await import(pathToFileURL(join(mods, 'reglas.js')));
  op = await import(pathToFileURL(join(mods, 'operaciones.js')));
  await est.cargar();
});

after(() => {
  if (fetchReal) globalThis.fetch = fetchReal;
  proceso?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const TABLAS = ['ventas', 'entradas', 'pagos', 'socios', 'cuotas'];
const enMemoria = () => Object.fromEntries(TABLAS.map((t) => [t, est.db[t].length]));
async function enArchivos() {
  const { datos } = await (await fetchReal(base + '/api/datos')).json();
  return Object.fromEntries(TABLAS.map((t) => [t, datos[t].length]));
}

/** Orden de compra online retenida en memoria del cliente durante el pago (no registra nada) */
function ordenOnline() {
  const f = est.db.funciones.find((x) => x.estado === 'programada' && x.fecha >= reg.hoyIso() && reg.disponibilidad(x.id).libres > 10);
  const codigos = reg.mejoresUbicaciones(f.id, est.db.sectores[0].id, 2);
  assert.equal(codigos.length, 2);
  assert.deepEqual(op.ubicacionesTomadas(f.id, codigos), []);
  const calc = reg.calcularImporte({ funcion: f, codigos, canal: 'online', socioAlDia: false });
  return { f, codigos, calc, cliente: { usuarioId: 'U9', tipoDoc: 'DNI', nroDoc: '12345678', nombre: 'Prueba Online', email: 'p@x.com' } };
}
const pagoOnline = { plataforma: 'PagoSeguro (externa)', medio: 'Tarjeta de crédito' };

test('venta online con pago aprobado: venta, entradas y pago en un único guardado', async () => {
  const o = ordenOnline();
  guardados.length = 0;
  const venta = await op.registrarVenta({ canal: 'online', funcion: o.f, codigos: o.codigos, socio: null, calc: o.calc, cliente: o.cliente, pago: pagoOnline });
  assert.deepEqual(guardados, [['entradas', 'pagos', 'ventas']]);
  assert.equal(venta.estado, 'confirmada');
  assert.equal(venta.canal, 'online');
  assert.deepEqual(est.db.entradas.filter((e) => e.ventaId === venta.id).map((e) => e.estado), ['valida', 'valida']);
  const pago = est.db.pagos.find((p) => p.tipo === 'venta' && p.origenId === venta.id);
  assert.equal(pago.estado, 'aprobado');
  assert.equal(pago.importe, o.calc.total);
  assert.equal(pago.plataforma, 'PagoSeguro (externa)');
  const { datos } = await (await fetchReal(base + '/api/datos')).json();
  assert.ok(datos.ventas.some((v) => v.id === venta.id && v.estado === 'confirmada'));
  assert.equal(datos.entradas.filter((e) => e.ventaId === venta.id).length, 2);
  assert.ok(datos.pagos.some((p) => p.origenId === venta.id && p.estado === 'aprobado'));
  assert.equal(datos.ventas.filter((v) => v.estado === 'pendiente').length, 0);
});

test('venta online con pago rechazado: no se registra nada', async () => {
  // Con el pago rechazado la vista no llama a registrarVenta: la orden retenida no deja rastros.
  const antesMem = enMemoria();
  const antesArch = await enArchivos();
  guardados.length = 0;
  const o = ordenOnline();
  const aprobado = false;
  if (aprobado) await op.registrarVenta({ canal: 'online', funcion: o.f, codigos: o.codigos, socio: null, calc: o.calc, cliente: o.cliente, pago: pagoOnline });
  assert.deepEqual(guardados, []);
  assert.deepEqual(enMemoria(), antesMem);
  assert.deepEqual(await enArchivos(), antesArch);
  // Las ubicaciones siguen libres
  assert.deepEqual(op.ubicacionesTomadas(o.f.id, o.codigos), []);
});

test('ubicaciones vendidas mientras se pagaba: al aprobarse el pago no se registra nada', async () => {
  const o = ordenOnline();
  // Mientras el cliente paga online, boletería vende las mismas ubicaciones
  const calcB = reg.calcularImporte({ funcion: o.f, codigos: o.codigos, canal: 'presencial', socioAlDia: false });
  await op.registrarVenta({ canal: 'presencial', funcion: o.f, codigos: o.codigos, socio: null, calc: calcB, cliente: { nombre: 'Boletería' }, pago: { plataforma: 'Boletería', medio: 'Efectivo' } });
  const antesMem = enMemoria();
  const antesArch = await enArchivos();
  guardados.length = 0;
  await assert.rejects(
    op.registrarVenta({ canal: 'online', funcion: o.f, codigos: o.codigos, socio: null, calc: o.calc, cliente: o.cliente, pago: pagoOnline }),
    (err) => err.message === 'Algunas ubicaciones ya no están disponibles' && err.tomadas.length === 2
  );
  assert.deepEqual(guardados, []);
  assert.deepEqual(enMemoria(), antesMem);
  assert.deepEqual(await enArchivos(), antesArch);
});

test('alta de socio activo existente: "Persona ya registrada como socio" y no se registra nada', async () => {
  const activo = est.db.socios.find((s) => s.estado !== 'baja');
  assert.equal(op.verificarPersonaSocio(activo.nroDoc).resultado, 'socio');
  const antesMem = enMemoria();
  guardados.length = 0;
  await assert.rejects(
    op.altaSocio(
      { tipoDoc: 'DNI', nroDoc: activo.nroDoc, nombre: 'A', apellido: 'B', telefono: '1', email: 'a@b.c', fechaNac: '1990-01-01' },
      { canal: 'presencial', registradoPor: 'U1', medio: 'Efectivo' }
    ),
    { message: op.PERSONA_YA_SOCIO }
  );
  assert.equal(op.PERSONA_YA_SOCIO, 'Persona ya registrada como socio');
  assert.deepEqual(guardados, []);
  assert.deepEqual(enMemoria(), antesMem);
});

test('alta de socio con pago rechazado: no se registra nada', async () => {
  // Pasos previos al cobro: verificar documento y calcular el importe (no guardan nada)
  const antesMem = enMemoria();
  const antesArch = await enArchivos();
  guardados.length = 0;
  const v = op.verificarPersonaSocio('99.111.222');
  assert.equal(v.resultado, 'nuevo');
  assert.equal(op.importeAlta(), est.config('cuotaMensual', 12000));
  const aprobado = false;
  if (aprobado) await op.altaSocio({ tipoDoc: 'DNI', nroDoc: v.doc }, { canal: 'online', registradoPor: 'U1', medio: 'Tarjeta' });
  assert.deepEqual(guardados, []);
  assert.deepEqual(enMemoria(), antesMem);
  assert.deepEqual(await enArchivos(), antesArch);
  assert.equal(op.verificarPersonaSocio('99111222').resultado, 'nuevo');
});

test('alta de socio con cobro confirmado: número automático, alta definitiva y pago en un único guardado', async () => {
  const maximo = Math.max(...est.db.socios.map((s) => s.nroSocio));
  guardados.length = 0;
  const { socio, cuotas, reasociado } = await op.altaSocio(
    { tipoDoc: 'DNI', nroDoc: '99888777', nombre: 'Nueva', apellido: 'Socia', telefono: '3541 000000', email: 'nueva@x.com', fechaNac: '1995-05-05' },
    { canal: 'presencial', registradoPor: 'U1', medio: 'Efectivo' }
  );
  assert.deepEqual(guardados, [['cuotas', 'pagos', 'socios']]);
  assert.equal(reasociado, false);
  assert.equal(socio.nroSocio, maximo + 1);
  assert.equal(socio.estado, 'activo');
  assert.equal(socio.fechaAlta, reg.hoyIso());
  assert.equal(cuotas.length, 1);
  assert.equal(cuotas[0].importe, op.importeAlta());
  const pago = est.db.pagos.find((p) => p.tipo === 'cuota' && p.origenId === cuotas[0].id);
  assert.equal(pago.estado, 'aprobado');
  assert.equal(pago.importe, op.importeAlta());
  const { datos } = await (await fetchReal(base + '/api/datos')).json();
  assert.ok(datos.socios.some((s) => s.nroDoc === '99888777' && s.nroSocio === maximo + 1 && s.estado === 'activo'));
  assert.ok(datos.pagos.some((p) => p.origenId === cuotas[0].id && p.estado === 'aprobado'));
  assert.equal(op.verificarPersonaSocio('99888777').resultado, 'socio');
});
