// Genera docs/ajustes-informe-software.pdf a partir del .md con el jsPDF incluido en public/vendor.
// Uso (desde la raíz del repositorio): node docs/generar-pdf.mjs
// Fuente: Droid Sans del sistema (/usr/share/fonts/droid); si no está, usa Helvetica.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { jsPDF } = require(path.join(aqui, '..', 'public', 'vendor', 'jspdf.umd.min.js'));

const md = fs.readFileSync(path.join(aqui, 'ajustes-informe-software.md'), 'utf8');
const salida = path.join(aqui, 'ajustes-informe-software.pdf');

const doc = new jsPDF({ unit: 'mm', format: 'a4' });
let FUENTE = 'helvetica';
const ttf = { normal: '/usr/share/fonts/droid/DroidSans.ttf', bold: '/usr/share/fonts/droid/DroidSans-Bold.ttf' };
if (fs.existsSync(ttf.normal) && fs.existsSync(ttf.bold)) {
  for (const [estilo, ruta] of Object.entries(ttf)) {
    const nombre = path.basename(ruta);
    doc.addFileToVFS(nombre, fs.readFileSync(ruta).toString('base64'));
    doc.addFont(nombre, 'Droid', estilo);
  }
  FUENTE = 'Droid';
}
// Caracteres sin glifo en la fuente
const texto = (s) => s.replace(/→/g, '›').replace(/ /g, ' ');

const A4 = { w: 210, h: 297 };
const M = { izq: 15, der: 15, arr: 14, aba: 14 };
const ANCHO = A4.w - M.izq - M.der;
const CUERPO = 9.2;
const INTER = 1.28;
const ORO = [150, 110, 30];
let y = M.arr;

const alto = (pt) => (pt * 0.3528) * INTER;
function salto(necesario) {
  if (y + necesario > A4.h - M.aba) {
    doc.addPage();
    y = M.arr;
  }
}

/** Divide un texto con **negritas** en palabras con estilo */
function tokens(s) {
  const out = [];
  texto(s).split('**').forEach((seg, i) => {
    const estilo = i % 2 ? 'bold' : 'normal';
    for (const p of seg.split(/(\s+)/)) if (p) out.push({ t: p, estilo });
  });
  return out;
}

/** Arma las líneas de un texto enriquecido dentro de un ancho */
function lineas(s, ancho, pt, estiloBase = 'normal') {
  doc.setFontSize(pt);
  const res = [];
  let actual = [];
  let x = 0;
  for (const tk of tokens(s)) {
    const estilo = estiloBase === 'bold' ? 'bold' : tk.estilo;
    doc.setFont(FUENTE, estilo);
    const w = doc.getTextWidth(tk.t);
    if (/^\s+$/.test(tk.t)) {
      if (actual.length) { actual.push({ ...tk, estilo, w }); x += w; }
      continue;
    }
    if (x + w > ancho && actual.length) {
      while (actual.length && /^\s+$/.test(actual.at(-1).t)) actual.pop();
      res.push(actual);
      actual = [];
      x = 0;
    }
    actual.push({ ...tk, estilo, w });
    x += w;
  }
  if (actual.length) res.push(actual);
  return res;
}

function dibujarLinea(linea, x0, yy, pt) {
  doc.setFontSize(pt);
  let x = x0;
  for (const tk of linea) {
    doc.setFont(FUENTE, tk.estilo);
    if (!/^\s+$/.test(tk.t)) doc.text(tk.t, x, yy);
    x += tk.w;
  }
}

function parrafo(s, { sangria = 0, pt = CUERPO, estilo = 'normal', vineta = null, color = [25, 25, 25], despues = 1.3 } = {}) {
  const ls = lineas(s, ANCHO - sangria, pt, estilo);
  const h = alto(pt);
  doc.setTextColor(...color);
  ls.forEach((l, i) => {
    salto(h);
    if (i === 0 && vineta) {
      doc.setFont(FUENTE, 'normal');
      doc.setFontSize(pt);
      doc.text(vineta, M.izq + sangria - 3.2, y + h * 0.75);
    }
    dibujarLinea(l, M.izq + sangria, y + h * 0.75, pt);
    y += h;
  });
  y += despues;
}

function tabla(filas) {
  const [cab, ...cuerpo] = filas;
  const n = cab.length;
  const pt = CUERPO - 0.6;
  // Ancho de cada columna proporcional al contenido (con mínimo)
  const largos = cab.map((_, c) => Math.max(...filas.map((f) => Math.min((f[c] || '').length, 90)), 8));
  const total = largos.reduce((a, b) => a + b, 0);
  const anchos = largos.map((l) => (l / total) * ANCHO);
  const pad = 1.2;
  const h = alto(pt);
  const fila = (celdas, esCab) => {
    const ls = celdas.map((t, c) => lineas(t || '', anchos[c] - 2 * pad, pt, esCab ? 'bold' : 'normal'));
    const altoFila = Math.max(...ls.map((l) => l.length)) * h + 2 * pad - 0.4;
    salto(altoFila);
    let x = M.izq;
    if (esCab) {
      doc.setFillColor(242, 234, 214);
      doc.rect(M.izq, y, ANCHO, altoFila, 'F');
    }
    doc.setDrawColor(190, 180, 160);
    doc.setLineWidth(0.15);
    doc.setTextColor(25, 25, 25);
    ls.forEach((l, c) => {
      doc.rect(x, y, anchos[c], altoFila);
      l.forEach((linea, i) => dibujarLinea(linea, x + pad, y + pad + h * (i + 0.75) - 0.2, pt));
      x += anchos[c];
    });
    y += altoFila;
  };
  fila(cab, true);
  for (const f of cuerpo) fila(f.length < n ? [...f, ...Array(n - f.length).fill('')] : f, false);
  y += 2;
}

// ---------------------------------------------------------------------------
const renglones = md.split('\n');
let tablaActual = null;
const cerrarTabla = () => {
  if (tablaActual) tabla(tablaActual);
  tablaActual = null;
};
for (let i = 0; i < renglones.length; i++) {
  const r = renglones[i];
  if (r.startsWith('|')) {
    const celdas = r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (celdas.every((c) => /^-+$/.test(c))) continue;
    (tablaActual ||= []).push(celdas);
    continue;
  }
  cerrarTabla();
  if (!r.trim()) continue;
  if (r.startsWith('# ')) {
    parrafo(r.slice(2), { pt: 14, estilo: 'bold', color: ORO, despues: 1 });
  } else if (r.startsWith('## ')) {
    y += 1.2;
    salto(12);
    parrafo(r.slice(3), { pt: 11.2, estilo: 'bold', color: ORO, despues: 0.4 });
    doc.setDrawColor(...ORO);
    doc.setLineWidth(0.3);
    doc.line(M.izq, y, M.izq + ANCHO, y);
    y += 1.6;
  } else if (r.startsWith('### ')) {
    salto(10);
    parrafo(r.slice(4), { pt: 9.6, estilo: 'bold', despues: 0.5 });
  } else if (r.startsWith('- ')) {
    parrafo(r.slice(2), { sangria: 4, vineta: '•', despues: 0.8 });
  } else {
    parrafo(r);
  }
}
cerrarTabla();

// Pie con número de página
const paginas = doc.getNumberOfPages();
for (let p = 1; p <= paginas; p++) {
  doc.setPage(p);
  doc.setFont(FUENTE, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 120);
  doc.text(`Teatro CaPaz S.A. · Ajustes entre el informe y el software · Página ${p} de ${paginas}`, A4.w / 2, A4.h - 7, { align: 'center' });
}
doc.setProperties({ title: 'Ajustes entre el informe y el software — Teatro CaPaz S.A.', author: 'Punto y Hacha' });
fs.writeFileSync(salida, Buffer.from(doc.output('arraybuffer')));
console.log(`PDF generado: ${path.relative(process.cwd(), salida)} (${paginas} páginas, fuente ${FUENTE})`);
