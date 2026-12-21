// Pruebas del servidor: carpeta de datos configurable (DATA_DIR), siembra inicial,
// guardado y endpoint de salud. Cada prueba usa una carpeta temporal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATOS_REPO = join(RAIZ, 'datos');

let dir;
let proceso;
let base;

function puertoLibre() {
  return new Promise((resolver, rechazar) => {
    const s = net.createServer();
    s.once('error', rechazar);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolver(port));
    });
  });
}

async function esperarSalud(url, ms = 10000) {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    try {
      const r = await fetch(url + '/api/salud');
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('El servidor no respondió a tiempo');
}

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'capaz-test-'));
  const puerto = await puertoLibre();
  base = `http://127.0.0.1:${puerto}`;
  proceso = spawn(process.execPath, ['server.js'], {
    cwd: RAIZ,
    env: { ...process.env, DATA_DIR: join(dir, 'datos'), PORT: String(puerto) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await esperarSalud(base);
});

after(() => {
  proceso?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test('GET /api/salud responde {ok:true}', async () => {
  const r = await fetch(base + '/api/salud');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
});

test('siembra la carpeta DATA_DIR (creada si falta) con los .txt del repositorio', () => {
  const destino = join(dir, 'datos');
  assert.ok(existsSync(join(destino, 'funciones.txt')));
  const esperados = readdirSync(DATOS_REPO).filter((f) => f.endsWith('.txt')).sort();
  const copiados = readdirSync(destino).filter((f) => f.endsWith('.txt')).sort();
  assert.deepEqual(copiados, esperados);
});

test('GET /api/datos devuelve las tablas leídas de DATA_DIR', async () => {
  const r = await fetch(base + '/api/datos');
  assert.equal(r.status, 200);
  const { datos } = await r.json();
  assert.ok(Array.isArray(datos.funciones) && datos.funciones.length > 0);
  assert.ok(Array.isArray(datos.generos));
});

test('POST /api/guardar persiste en DATA_DIR y no en datos/ del repositorio', async () => {
  const marca = 'Genero de prueba ' + Date.now();
  const { datos } = await (await fetch(base + '/api/datos')).json();
  const generos = [...datos.generos, { id: 'GTEST1', nombre: marca }];
  const r = await fetch(base + '/api/guardar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tablas: { generos }, origen: 'test', motivo: 'prueba' }),
  });
  assert.equal(r.status, 200);
  const respuesta = await r.json();
  assert.equal(respuesta.ok, true);
  assert.deepEqual(respuesta.tablas, ['generos']);
  assert.ok(respuesta.version, 'el guardado devuelve la nueva versión de los datos');

  const v = await (await fetch(base + '/api/version')).json();
  assert.equal(v.version, respuesta.version);

  assert.match(readFileSync(join(dir, 'datos', 'generos.txt'), 'utf8'), new RegExp(marca));
  assert.doesNotMatch(readFileSync(join(DATOS_REPO, 'generos.txt'), 'utf8'), new RegExp(marca));

  const releido = await (await fetch(base + '/api/datos')).json();
  assert.ok(releido.datos.generos.some((g) => g.id === 'GTEST1' && g.nombre === marca));
});

test('POST /api/guardar con JSON inválido responde 400 con error claro', async () => {
  const r = await fetch(base + '/api/guardar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{no es json',
  });
  assert.equal(r.status, 400);
  const cuerpo = await r.json();
  assert.equal(cuerpo.error, 'El cuerpo del pedido no es JSON válido');
});

test('ruta /api inexistente responde 404 en JSON', async () => {
  const r = await fetch(base + '/api/no-existe');
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: 'Ruta inexistente' });
});
