// Teatro CaPaz S.A. — manejo de los pedidos HTTP del prototipo.
// Lo usan el servidor local (server.js) y la función de Vercel (api/index.js).
// Solo usa módulos nativos de Node. El envío real de email es opcional (nodemailer + variables de entorno).

const fs = require('fs');
const path = require('path');
const ESQUEMAS = require('../esquemas');
const { crearAlmacen } = require('./almacen');

const RAIZ = path.join(__dirname, '..');
const PUBLICO = path.join(RAIZ, 'public');

cargarEnv();
const almacen = crearAlmacen();
let preparado = null;
function preparar() {
  if (!preparado) preparado = almacen.preparar().catch((e) => {
    preparado = null;
    throw e;
  });
  return preparado;
}

// ---------------------------------------------------------------------------
// Avisos en tiempo real (Server-Sent Events) para que todas las pestañas
// se actualicen cuando cambia un archivo. Solo en el servidor local: en Vercel
// las pestañas consultan /api/version cada pocos segundos.
// ---------------------------------------------------------------------------

const clientes = new Set();
function avisar(evento) {
  const msg = `data: ${JSON.stringify(evento)}\n\n`;
  for (const res of clientes) res.write(msg);
}

// ---------------------------------------------------------------------------
// Email (opcional)
// ---------------------------------------------------------------------------

let transporte = null;
function emailReal() {
  if (transporte !== null) return transporte;
  transporte = false;
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) return transporte;
  try {
    const nodemailer = require('nodemailer');
    transporte = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });
  } catch {
    console.log('  (nodemailer no está instalado: el envío de email queda simulado)');
  }
  return transporte;
}

async function enviarEmail({ para, asunto, html, adjuntos = [] }) {
  const t = emailReal();
  if (!t) return { enviado: true, simulado: true };
  await t.sendMail({
    from: `"Teatro CaPaz" <${process.env.GMAIL_USER}>`,
    to: para,
    subject: asunto,
    html,
    attachments: adjuntos.map((a) => ({
      filename: a.nombre,
      content: Buffer.from(a.base64, 'base64'),
      contentType: 'application/pdf',
    })),
  });
  return { enviado: true, simulado: false };
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function json(res, codigo, datos) {
  res.writeHead(codigo, { 'Content-Type': TIPOS['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(datos));
}

class ErrorPedido extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

function leerCuerpo(req) {
  return new Promise((resolver, rechazar) => {
    let cuerpo = '';
    let terminado = false;
    const fallar = (e) => {
      if (terminado) return;
      terminado = true;
      rechazar(e);
    };
    req.setEncoding?.('utf8');
    req.on('data', (c) => {
      if (terminado) return;
      cuerpo += c;
      if (cuerpo.length > 25e6) {
        fallar(new ErrorPedido(413, 'El cuerpo del pedido es demasiado grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (terminado) return;
      terminado = true;
      try {
        resolver(cuerpo ? JSON.parse(cuerpo) : {});
      } catch {
        rechazar(new ErrorPedido(400, 'El cuerpo del pedido no es JSON válido'));
      }
    });
    req.on('error', (e) => fallar(new ErrorPedido(400, 'Error al recibir el pedido: ' + e.message)));
    req.on('aborted', () => fallar(new ErrorPedido(400, 'El pedido fue cancelado por el cliente')));
  });
}

function servirArchivo(req, res) {
  let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (ruta === '/') ruta = '/index.html';
  const archivo = path.normalize(path.join(PUBLICO, ruta));
  if (!archivo.startsWith(PUBLICO)) return json(res, 403, { error: 'Acceso denegado' });
  fs.stat(archivo, (err, st) => {
    if (err || !st.isFile()) {
      // Las imágenes que no existen devuelven 404 (el sitio muestra "imagen no encontrada")
      if (path.extname(ruta)) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': TIPOS['.html'] });
      return fs.createReadStream(path.join(PUBLICO, 'index.html')).pipe(res);
    }
    const ext = path.extname(archivo).toLowerCase();
    res.writeHead(200, {
      'Content-Type': TIPOS[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.woff2' || archivo.includes('vendor') ? 'max-age=86400' : 'no-cache',
    });
    fs.createReadStream(archivo).pipe(res);
  });
}

// En Vercel, vercel.json reescribe /api/<ruta> a /api/index?__ruta=<ruta>
function rutaPedida(url) {
  const reescrita = url.searchParams.get('__ruta');
  if (reescrita !== null && (url.pathname === '/api/index' || url.pathname === '/api')) return '/api/' + reescrita;
  return url.pathname;
}

async function manejar(req, res) {
  const url = new URL(req.url, 'http://x');
  const ruta = rutaPedida(url);
  try {
    if (ruta === '/api/salud' && req.method === 'GET') {
      return json(res, 200, { ok: true });
    }

    if (ruta === '/api/datos' && req.method === 'GET') {
      await preparar();
      const { datos, version } = await almacen.leerTodo();
      return json(res, 200, { datos, version, tiempoReal: almacen.tiempoReal, email: emailReal() ? 'real' : 'simulado' });
    }

    if (ruta === '/api/version' && req.method === 'GET') {
      return json(res, 200, await almacen.version());
    }

    if (ruta === '/api/guardar' && req.method === 'POST') {
      const { tablas = {}, origen = '', motivo = '' } = await leerCuerpo(req);
      if (!tablas || typeof tablas !== 'object' || Array.isArray(tablas)) {
        return json(res, 400, { error: 'Formato inválido: se esperaba un objeto "tablas"' });
      }
      const nombres = Object.keys(tablas).filter((t) => ESQUEMAS[t]);
      for (const t of nombres) {
        if (!Array.isArray(tablas[t])) return json(res, 400, { error: `Formato inválido: la tabla "${t}" debe ser una lista` });
      }
      await preparar();
      const aGuardar = Object.fromEntries(nombres.map((t) => [t, tablas[t]]));
      const version = await almacen.escribir(aGuardar, { origen, motivo });
      avisar({ tipo: 'cambio', tablas: nombres, origen, motivo, momento: Date.now() });
      return json(res, 200, { ok: true, tablas: nombres, version });
    }

    if (ruta === '/api/eventos') {
      if (almacen.tiempoReal !== 'eventos') return json(res, 404, { error: 'Ruta inexistente' });
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write('retry: 2000\n\n');
      clientes.add(res);
      const latido = setInterval(() => res.write(': latido\n\n'), 25000);
      req.on('close', () => {
        clearInterval(latido);
        clientes.delete(res);
      });
      return;
    }

    if (ruta === '/api/email' && req.method === 'POST') {
      const datos = await leerCuerpo(req);
      try {
        return json(res, 200, await enviarEmail(datos));
      } catch (e) {
        console.error('  Error al enviar email:', e.message);
        return json(res, 200, { enviado: false, error: e.message });
      }
    }

    if (ruta === '/api/restablecer' && req.method === 'POST') {
      const version = await almacen.restablecer();
      avisar({ tipo: 'cambio', tablas: Object.keys(ESQUEMAS), origen: 'servidor', motivo: 'restablecer', momento: Date.now() });
      return json(res, 200, { ok: true, version });
    }

    if (ruta.startsWith('/api/')) return json(res, 404, { error: 'Ruta inexistente' });
    servirArchivo(req, res);
  } catch (e) {
    if (res.headersSent) {
      console.error(e);
      return res.end();
    }
    if (e instanceof ErrorPedido) return json(res, e.codigo, { error: e.message });
    console.error(e);
    json(res, 500, { error: 'Error interno del servidor', detalle: e.message });
  }
}

function cargarEnv() {
  const archivo = path.join(RAIZ, '.env');
  if (!fs.existsSync(archivo)) return;
  for (const linea of fs.readFileSync(archivo, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

module.exports = { manejar, preparar, almacen, emailReal };
