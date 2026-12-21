// Almacenamiento de los archivos de datos (un archivo .txt por entidad, campos separados por "|").
//
// Hay dos lugares posibles para los archivos, con el mismo formato:
//   - Carpeta local (por defecto datos/, o DATA_DIR): ejecución local con "node server.js".
//   - Vercel Blob (cuando existe BLOB_READ_WRITE_TOKEN): despliegue en Vercel, donde las
//     funciones no tienen un disco propio que se conserve entre pedidos.
//
// En Vercel Blob, además de los .txt se guarda "_version.json", que indica qué archivo cambió
// por última vez. Así cada instancia sabe qué archivos volver a leer y las pestañas abiertas
// pueden enterarse de los cambios consultando /api/version.

const fs = require('fs');
const os = require('os');
const path = require('path');
const ESQUEMAS = require('../esquemas');

const RAIZ = path.join(__dirname, '..');
const DATOS_REPO = path.join(RAIZ, 'datos');
const TABLAS = Object.keys(ESQUEMAS);

// ---------------------------------------------------------------------------
// Formato de los archivos
// ---------------------------------------------------------------------------

function campos(tabla) {
  return ESQUEMAS[tabla].map((c) => {
    const [nombre, tipo] = c.split(':');
    return { nombre, tipo: tipo || 's' };
  });
}

function parsearTabla(tabla, texto) {
  const defs = campos(tabla);
  return String(texto || '')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((linea) => {
      const valores = linea.split('|');
      const reg = {};
      defs.forEach((d, i) => {
        const v = (valores[i] ?? '').trim();
        if (d.tipo === 'n') reg[d.nombre] = v === '' ? 0 : Number(v);
        else if (d.tipo === 'b') reg[d.nombre] = v === '1';
        else reg[d.nombre] = v;
      });
      return reg;
    });
}

function limpiar(v) {
  return String(v ?? '').replace(/[|\r\n]+/g, ' ').trim();
}

function serializarTabla(tabla, registros) {
  const defs = campos(tabla);
  const encabezado =
    `# Teatro CaPaz S.A. — archivo de ${tabla}\n` +
    `# Campos: ${defs.map((d) => d.nombre).join(' | ')}\n`;
  const lineas = registros.map((r) =>
    defs
      .map((d) => {
        const v = r[d.nombre];
        if (d.tipo === 'b') return v ? '1' : '0';
        if (d.tipo === 'n') return Number.isFinite(Number(v)) ? String(Number(v)) : '0';
        return limpiar(v);
      })
      .join('|')
  );
  return encabezado + lineas.join('\n') + '\n';
}

// Genera los datos de ejemplo en una carpeta temporal y devuelve el texto de cada archivo
function generarEnMemoria() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capaz-datos-'));
  try {
    delete require.cache[require.resolve('../scripts/generar-datos')];
    require('../scripts/generar-datos').generar(dir);
    return leerCarpeta(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function leerCarpeta(dir) {
  const textos = {};
  for (const t of TABLAS) {
    const archivo = path.join(dir, t + '.txt');
    if (fs.existsSync(archivo)) textos[t] = fs.readFileSync(archivo, 'utf8');
  }
  return textos;
}

// ---------------------------------------------------------------------------
// Carpeta local
// ---------------------------------------------------------------------------

function almacenCarpeta(carpeta) {
  const DATOS = path.resolve(carpeta);
  let version = Date.now();

  return {
    tipo: 'carpeta',
    descripcion: DATOS,
    tiempoReal: 'eventos',

    // Si la carpeta está vacía se siembra: copiando los .txt del repositorio
    // (cuando DATA_DIR es otra carpeta, p. ej. un volumen) o generando datos de ejemplo.
    async preparar() {
      fs.mkdirSync(DATOS, { recursive: true });
      if (fs.existsSync(path.join(DATOS, 'funciones.txt'))) return;
      const txtRepo =
        DATOS !== DATOS_REPO && fs.existsSync(DATOS_REPO)
          ? fs.readdirSync(DATOS_REPO).filter((f) => f.endsWith('.txt'))
          : [];
      if (txtRepo.length) {
        console.log(`  Copiando datos iniciales del repositorio a ${DATOS}…`);
        for (const f of txtRepo) {
          const destino = path.join(DATOS, f);
          if (!fs.existsSync(destino)) fs.copyFileSync(path.join(DATOS_REPO, f), destino);
        }
        return;
      }
      console.log(`  Generando datos de ejemplo en ${DATOS}…`);
      require('../scripts/generar-datos').generar(DATOS);
    },

    async leerTodo() {
      const salida = {};
      for (const t of TABLAS) {
        const archivo = path.join(DATOS, t + '.txt');
        salida[t] = fs.existsSync(archivo) ? parsearTabla(t, fs.readFileSync(archivo, 'utf8')) : [];
      }
      return { datos: salida, version: String(version) };
    },

    async escribir(tablas) {
      for (const [t, registros] of Object.entries(tablas)) {
        const archivo = path.join(DATOS, t + '.txt');
        const temporal = archivo + '.tmp';
        fs.writeFileSync(temporal, serializarTabla(t, registros), 'utf8');
        fs.renameSync(temporal, archivo);
      }
      version = Math.max(Date.now(), version + 1);
      return String(version);
    },

    async restablecer() {
      delete require.cache[require.resolve('../scripts/generar-datos')];
      require('../scripts/generar-datos').generar(DATOS);
      version = Math.max(Date.now(), version + 1);
      return String(version);
    },

    async version() {
      return { version: String(version) };
    },
  };
}

// ---------------------------------------------------------------------------
// Vercel Blob
// ---------------------------------------------------------------------------

function almacenBlob() {
  const blob = require('@vercel/blob');
  const PREFIJO = 'datos/';
  const VERSION = PREFIJO + '_version.json';
  const opcionesPut = {
    access: 'private',
    addRandomSuffix: false,
    contentType: 'text/plain; charset=utf-8',
    cacheControlMaxAge: 60,
  };

  // Copia en memoria de esta instancia: se vuelve a leer solo lo que cambió
  const copia = { sellos: {}, tablas: {} };

  async function leerTexto(ruta) {
    const r = await blob.get(ruta, { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return { texto: await new Response(r.stream).text(), etag: r.blob.etag };
  }

  async function leerVersion() {
    const r = await leerTexto(VERSION);
    if (!r) return null;
    try {
      return { ...JSON.parse(r.texto), etag: r.etag };
    } catch {
      return null;
    }
  }

  async function subirTablas(textos) {
    await Promise.all(
      Object.entries(textos).map(([t, texto]) => blob.put(PREFIJO + t + '.txt', texto, { ...opcionesPut, allowOverwrite: true }))
    );
  }

  // Actualiza _version.json con escritura condicional (si otra instancia lo cambió
  // al mismo tiempo, se vuelve a leer y se reintenta)
  async function registrarCambio(nombres, detalle) {
    for (let intento = 0; intento < 5; intento++) {
      const actual = (await leerVersion()) || { sellos: {} };
      const sello = Math.max(Date.now(), Number(actual.version || 0) + 1);
      const nueva = {
        version: String(sello),
        sellos: { ...actual.sellos },
        ultimo: { tablas: nombres, origen: detalle.origen || '', motivo: detalle.motivo || '', momento: sello },
      };
      for (const t of nombres) nueva.sellos[t] = String(sello);
      const opciones = { ...opcionesPut, contentType: 'application/json', allowOverwrite: true };
      if (actual.etag) opciones.ifMatch = actual.etag;
      try {
        await blob.put(VERSION, JSON.stringify(nueva), opciones);
        return nueva.version;
      } catch (e) {
        if (!(e instanceof blob.BlobPreconditionFailedError)) throw e;
      }
    }
    throw new Error('No se pudo registrar el cambio: demasiados guardados simultáneos');
  }

  return {
    tipo: 'blob',
    descripcion: 'Vercel Blob (' + PREFIJO + ')',
    tiempoReal: 'sondeo',

    // Si el almacén está vacío se siembra con los .txt del repositorio
    async preparar() {
      if (await leerVersion()) return;
      const textos = fs.existsSync(path.join(DATOS_REPO, 'funciones.txt')) ? leerCarpeta(DATOS_REPO) : generarEnMemoria();
      console.log('  Copiando datos iniciales del repositorio a Vercel Blob…');
      await subirTablas(textos);
      await registrarCambio(Object.keys(textos), { origen: 'servidor', motivo: 'siembra' });
    },

    async leerTodo() {
      let v = await leerVersion();
      if (!v) {
        await this.preparar();
        v = await leerVersion();
      }
      const sellos = (v && v.sellos) || {};
      await Promise.all(
        TABLAS.map(async (t) => {
          if (copia.tablas[t] && copia.sellos[t] === sellos[t]) return;
          const r = await leerTexto(PREFIJO + t + '.txt');
          copia.tablas[t] = r ? parsearTabla(t, r.texto) : [];
          copia.sellos[t] = sellos[t];
        })
      );
      const datos = {};
      for (const t of TABLAS) datos[t] = copia.tablas[t];
      return { datos, version: v ? v.version : '0' };
    },

    async escribir(tablas, detalle = {}) {
      const textos = {};
      for (const [t, registros] of Object.entries(tablas)) textos[t] = serializarTabla(t, registros);
      await subirTablas(textos);
      return registrarCambio(Object.keys(textos), detalle);
    },

    async restablecer() {
      const textos = generarEnMemoria();
      await subirTablas(textos);
      return registrarCambio(Object.keys(textos), { origen: 'servidor', motivo: 'restablecer' });
    },

    async version() {
      const v = await leerVersion();
      if (!v) return { version: '0' };
      return { version: v.version, ...(v.ultimo || {}) };
    },
  };
}

function crearAlmacen() {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return almacenBlob();
  return almacenCarpeta(process.env.DATA_DIR || DATOS_REPO);
}

module.exports = { crearAlmacen, parsearTabla, serializarTabla };
