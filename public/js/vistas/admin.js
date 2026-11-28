// Administración (permiso "admin"): alcances de soporte del Sistema de Información.
// Cada sección es un ABM (registrar, modificar y consultar) descripto por configuración:
// la tabla de datos, sus campos del formulario, las columnas de la consulta y las validaciones.
// Para agregar una sección nueva, sumar un objeto a SECCIONES.
import { db, guardar, nuevoId, usuarioActual } from '../estado.js';
import { hoyIso, horaActual } from '../reglas.js';
import { icono, esc, etiqueta, nota, aviso, abrirModal, errorCampo, setCargando, fechaCorta, numero } from '../ui.js';
import { validarEstadoSala, funcionesFuturasDeSala } from '../programacion-reglas.js';

let raizActual = null;
let seccion = 'salas';
const busquedas = {};

const lista = (tabla) => db[tabla] || [];
const buscarPor = (tabla, id) => lista(tabla).find((r) => r.id === id);
const ahora = () => `${hoyIso()} ${horaActual()}`;
const normal = (s) => String(s ?? '').trim().toLowerCase();

/**
 * Aplica cambios en memoria y los guarda en los archivos.
 * aplicar() debe reemplazar registros (no modificarlos en el lugar) para poder deshacer:
 * si el guardado falla, las tablas vuelven a su contenido anterior y no quedan registros fantasma.
 */
export async function guardarCambios(tablas, aplicar, motivo) {
  const antes = tablas.map((t) => {
    if (!Array.isArray(db[t])) db[t] = [];
    return { t, arr: db[t], copia: db[t].slice() };
  });
  aplicar();
  try {
    await guardar(tablas, motivo);
  } catch (e) {
    // Si guardar() ya volvió a leer los datos del servidor, las listas son otras y no hay nada que deshacer
    for (const { t, arr, copia } of antes) if (db[t] === arr) arr.splice(0, arr.length, ...copia);
    throw e;
  }
}

/** Reemplaza (o agrega) un registro por id dentro de una tabla */
function reemplazar(tabla, registro) {
  const arr = db[tabla];
  const i = arr.findIndex((r) => r.id === registro.id);
  if (i >= 0) arr[i] = registro;
  else arr.push(registro);
}

// ---------------------------------------------------------------------------
// Configuración de las secciones
// ---------------------------------------------------------------------------

const ESTADO_SALA = { habilitada: ['Habilitada', 'exito'], inhabilitada: ['Inhabilitada', 'error'] };
const ESTADO_ACTIVO = { activo: ['Activo', 'exito'], inactivo: ['Inactivo', 'error'], activa: ['Activa', 'exito'], inactiva: ['Inactiva', 'error'] };

const opcionesTabla = (tabla, texto) => () => lista(tabla).map((r) => [r.id, texto(r)]);
const nombreDe = (tabla, campo = 'nombre') => (id) => buscarPor(tabla, id)?.[campo] || (id ? `${id} (no encontrado)` : '—');

const SECCIONES = [
  {
    id: 'salas',
    tabla: 'salas',
    titulo: 'Administrar Salas',
    corto: 'Salas',
    detalle: 'Capacidad, estado y habilitación',
    icono: 'door-open',
    singular: 'sala',
    prefijo: 'SA',
    largo: 1,
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre o número de sala', requerido: true, unico: true },
      { nombre: 'capacidad', etiqueta: 'Capacidad (ubicaciones)', tipo: 'numero', requerido: true, min: 1 },
      { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', requerido: true, opciones: () => [['habilitada', 'Habilitada'], ['inhabilitada', 'Inhabilitada']], porDefecto: 'habilitada' },
      { nombre: 'motivo', etiqueta: 'Motivo de inhabilitación', ayuda: 'Obligatorio si la sala queda inhabilitada.' },
      { nombre: 'caracteristicas', etiqueta: 'Características', tipo: 'area' },
    ],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'Sala', valor: (r) => `<strong>${esc(r.nombre)}</strong><br><span class="pequeno texto-3">${esc(r.caracteristicas)}</span>` },
      { titulo: 'Capacidad', der: true, valor: (r) => numero(r.capacidad) },
      { titulo: 'Estado', valor: (r) => etiqueta(ESTADO_SALA[r.estado] || [r.estado, 'info']) + (r.motivo ? `<br><span class="pequeno texto-3">${esc(r.motivo)}</span>` : '') },
      { titulo: 'Próximas funciones', der: true, valor: (r) => String(funcionesFuturasDeSala(r.id, lista('funciones'), ahora()).length) },
    ],
    preparar(v) {
      if (v.estado === 'habilitada') v.motivo = '';
      return v;
    },
    validar(v, original) {
      return validarEstadoSala(original || {}, v, lista('funciones'), ahora());
    },
    acciones: [
      {
        icono: (r) => (r.estado === 'habilitada' ? 'ban' : 'circle-check'),
        texto: (r) => (r.estado === 'habilitada' ? 'Inhabilitar' : 'Habilitar'),
        ejecutar: (r) => dialogoEstadoSala(r),
      },
    ],
  },
  {
    id: 'obras',
    tabla: 'obras',
    titulo: 'Administrar Obras de Teatro',
    corto: 'Obras de teatro',
    detalle: 'Género, elenco, país y duración',
    icono: 'drama',
    singular: 'obra',
    prefijo: 'O',
    largo: 1,
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre de la obra', requerido: true, unico: true },
      { nombre: 'generoId', etiqueta: 'Género', tipo: 'select', requerido: true, opciones: opcionesTabla('generos', (g) => g.nombre) },
      { nombre: 'director', etiqueta: 'Director', requerido: true },
      { nombre: 'actores', etiqueta: 'Actores principales', requerido: true },
      { nombre: 'pais', etiqueta: 'País de origen', tipo: 'select', requerido: true, opciones: () => lista('paises').map((p) => [p.nombre, p.nombre]) },
      { nombre: 'anio', etiqueta: 'Año de realización', tipo: 'numero', requerido: true, min: 1900, max: 2100 },
      { nombre: 'duracion', etiqueta: 'Duración (minutos)', tipo: 'numero', requerido: true, min: 1, max: 600 },
      { nombre: 'clasificacion', etiqueta: 'Clasificación', tipo: 'select', requerido: true, opciones: () => ['ATP', '+13', '+16', '+18'].map((c) => [c, c]) },
      { nombre: 'imagen', etiqueta: 'Imagen (ruta)', ayuda: 'Ej.: imagenes/funciones/O1.jpg. Si no existe se muestra “Imagen no encontrada”.' },
      { nombre: 'sinopsis', etiqueta: 'Sinopsis', tipo: 'area' },
    ],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'Obra', valor: (r) => `<strong>${esc(r.nombre)}</strong><br><span class="pequeno texto-3">${esc(r.director)}</span>` },
      { titulo: 'Género', valor: (r) => esc(nombreDe('generos')(r.generoId)) },
      { titulo: 'Actores', valor: (r) => `<span class="pequeno">${esc(r.actores)}</span>` },
      { titulo: 'País', valor: (r) => esc(r.pais) },
      { titulo: 'Año', der: true, valor: (r) => String(r.anio || '—') },
      { titulo: 'Duración', der: true, valor: (r) => (r.duracion ? `${r.duracion} min` : '—') },
    ],
  },
  {
    id: 'generos',
    tabla: 'generos',
    titulo: 'Administrar Géneros',
    corto: 'Géneros',
    detalle: 'Clasificación de las obras',
    icono: 'sparkles',
    singular: 'género',
    prefijo: 'G',
    largo: 1,
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, unico: true },
      { nombre: 'descripcion', etiqueta: 'Descripción', tipo: 'area' },
    ],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'Género', valor: (r) => `<strong>${esc(r.nombre)}</strong>` },
      { titulo: 'Descripción', valor: (r) => esc(r.descripcion) },
      { titulo: 'Obras', der: true, valor: (r) => String(lista('obras').filter((o) => o.generoId === r.id).length) },
    ],
  },
  {
    id: 'promociones',
    tabla: 'promociones',
    titulo: 'Administrar Promociones',
    corto: 'Promociones',
    detalle: 'Descuentos, vigencia y condiciones',
    icono: 'badge-percent',
    singular: 'promoción',
    prefijo: 'PR',
    largo: 1,
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, unico: true },
      { nombre: 'tipo', etiqueta: 'Tipo de descuento', tipo: 'select', requerido: true, opciones: () => [['porcentaje', 'Porcentaje sobre el precio']] },
      { nombre: 'valor', etiqueta: 'Porcentaje (%)', tipo: 'numero', requerido: true, min: 1, max: 100 },
      { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', requerido: true, opciones: () => [['activa', 'Activa'], ['inactiva', 'Inactiva']], porDefecto: 'activa' },
      { nombre: 'vigenciaDesde', etiqueta: 'Vigente desde', tipo: 'fecha', requerido: true },
      { nombre: 'vigenciaHasta', etiqueta: 'Vigente hasta', tipo: 'fecha', requerido: true },
      { nombre: 'condicion', etiqueta: 'Condición de aplicación', requerido: true, porDefecto: 'todas', ayuda: 'todas · funcion-martes · funcion-desde:AAAA-MM-DD' },
      { nombre: 'descripcion', etiqueta: 'Descripción', tipo: 'area' },
    ],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'Promoción', valor: (r) => `<strong>${esc(r.nombre)}</strong><br><span class="pequeno texto-3">${esc(r.descripcion)}</span>` },
      { titulo: 'Descuento', der: true, valor: (r) => `${r.valor} %` },
      { titulo: 'Vigencia', valor: (r) => `${fechaCorta(r.vigenciaDesde)} al ${fechaCorta(r.vigenciaHasta)}` },
      { titulo: 'Condición', valor: (r) => `<code>${esc(r.condicion)}</code>` },
      { titulo: 'Estado', valor: (r) => etiqueta(ESTADO_ACTIVO[r.estado] || [r.estado, 'info']) },
    ],
    validar(v) {
      const e = [];
      if (v.vigenciaDesde && v.vigenciaHasta && v.vigenciaHasta < v.vigenciaDesde) e.push({ campo: 'vigenciaHasta', mensaje: 'Debe ser posterior a la fecha de inicio.' });
      if (v.condicion && !/^(todas|funcion-martes|funcion-desde:\d{4}-\d{2}-\d{2})$/.test(v.condicion))
        e.push({ campo: 'condicion', mensaje: 'Usá: todas, funcion-martes o funcion-desde:AAAA-MM-DD.' });
      return e;
    },
  },
  {
    id: 'tiposUbicacion',
    tabla: 'tiposUbicacion',
    titulo: 'Administrar Tipos de Ubicación',
    corto: 'Tipos de ubicación',
    detalle: 'Platea, palcos y numeración',
    icono: 'armchair',
    singular: 'tipo de ubicación',
    prefijo: 'TU',
    largo: 1,
    campos: [
      { nombre: 'denominacion', etiqueta: 'Denominación', requerido: true, unico: true },
      { nombre: 'planta', etiqueta: 'Sector o planta', requerido: true },
      { nombre: 'desde', etiqueta: 'Numeración desde', tipo: 'numero', requerido: true, min: 1 },
      { nombre: 'hasta', etiqueta: 'Numeración hasta', tipo: 'numero', requerido: true, min: 1 },
      { nombre: 'descripcion', etiqueta: 'Descripción y características', tipo: 'area' },
    ],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'Denominación', valor: (r) => `<strong>${esc(r.denominacion)}</strong>` },
      { titulo: 'Planta', valor: (r) => esc(r.planta) },
      { titulo: 'Numeración', valor: (r) => `${r.desde} a ${r.hasta}` },
      { titulo: 'Descripción', valor: (r) => esc(r.descripcion) },
    ],
    validar(v) {
      return Number(v.hasta) < Number(v.desde) ? [{ campo: 'hasta', mensaje: 'Debe ser mayor o igual al número inicial.' }] : [];
    },
  },
  {
    id: 'empleados',
    tabla: 'empleados',
    titulo: 'Administrar RR.HH.',
    corto: 'RR.HH.',
    detalle: 'Empleados, legajos y cargos',
    icono: 'users',
    singular: 'empleado',
    prefijo: 'EM',
    largo: 3,
    campos: [
      { nombre: 'legajo', etiqueta: 'Legajo', requerido: true, unico: true },
      { nombre: 'tipoDoc', etiqueta: 'Tipo de documento', tipo: 'select', requerido: true, opciones: () => ['DNI', 'Pasaporte', 'LE', 'LC'].map((t) => [t, t]), porDefecto: 'DNI' },
      { nombre: 'nroDoc', etiqueta: 'Número de documento', requerido: true, unico: true, patron: /^\d{6,9}$/, mensajePatron: 'Solo números (6 a 9 dígitos).' },
      { nombre: 'nombre', etiqueta: 'Nombre', requerido: true },
      { nombre: 'apellido', etiqueta: 'Apellido', requerido: true },
      { nombre: 'cargoId', etiqueta: 'Cargo', tipo: 'select', requerido: true, opciones: opcionesTabla('cargos', (c) => c.denominacion) },
      { nombre: 'email', etiqueta: 'Correo electrónico', tipo: 'email' },
      { nombre: 'telefono', etiqueta: 'Teléfono' },
      { nombre: 'domicilio', etiqueta: 'Domicilio' },
      { nombre: 'fechaIngreso', etiqueta: 'Fecha de ingreso', tipo: 'fecha', requerido: true },
      { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', requerido: true, opciones: () => [['activo', 'Activo'], ['inactivo', 'Inactivo']], porDefecto: 'activo' },
    ],
    columnas: [
      { titulo: 'Legajo', valor: (r) => esc(r.legajo) },
      { titulo: 'Empleado', valor: (r) => `<strong>${esc(r.apellido)}, ${esc(r.nombre)}</strong><br><span class="pequeno texto-3">${esc(r.tipoDoc)} ${esc(r.nroDoc)}</span>` },
      { titulo: 'Cargo', valor: (r) => esc(nombreDe('cargos', 'denominacion')(r.cargoId)) },
      { titulo: 'Contacto', valor: (r) => `<span class="pequeno">${esc(r.email)}<br>${esc(r.telefono)}</span>` },
      { titulo: 'Ingreso', valor: (r) => fechaCorta(r.fechaIngreso) },
      { titulo: 'Estado', valor: (r) => etiqueta(ESTADO_ACTIVO[r.estado] || [r.estado, 'info']) },
    ],
    validar(v) {
      return v.fechaIngreso && v.fechaIngreso > hoyIso() ? [{ campo: 'fechaIngreso', mensaje: 'No puede ser una fecha futura.' }] : [];
    },
  },
  {
    id: 'cargos',
    tabla: 'cargos',
    titulo: 'Administrar Cargos',
    corto: 'Cargos',
    detalle: 'Puestos del personal',
    icono: 'id-card',
    singular: 'cargo',
    prefijo: 'CG',
    largo: 1,
    campos: [
      { nombre: 'denominacion', etiqueta: 'Nombre del cargo', requerido: true, unico: true },
      { nombre: 'descripcion', etiqueta: 'Descripción', tipo: 'area' },
    ],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'Cargo', valor: (r) => `<strong>${esc(r.denominacion)}</strong>` },
      { titulo: 'Descripción', valor: (r) => esc(r.descripcion) },
      { titulo: 'Empleados', der: true, valor: (r) => String(lista('empleados').filter((e) => e.cargoId === r.id && e.estado === 'activo').length) },
    ],
  },
  {
    id: 'paises',
    tabla: 'paises',
    titulo: 'Administrar Países',
    corto: 'Países',
    detalle: 'Países de origen y domicilios',
    icono: 'map-pin',
    singular: 'país',
    prefijo: 'PA',
    largo: 1,
    campos: [{ nombre: 'nombre', etiqueta: 'Nombre', requerido: true, unico: true }],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'País', valor: (r) => `<strong>${esc(r.nombre)}</strong>` },
      { titulo: 'Provincias', der: true, valor: (r) => String(lista('provincias').filter((p) => p.paisId === r.id).length) },
      { titulo: 'Obras', der: true, valor: (r) => String(lista('obras').filter((o) => o.pais === r.nombre).length) },
    ],
    // Las obras guardan el nombre del país: si se renombra, se actualizan también
    tablasExtra: ['obras'],
    alGuardar(nuevo, original) {
      if (!original || original.nombre === nuevo.nombre) return;
      for (const o of lista('obras').filter((x) => x.pais === original.nombre)) reemplazar('obras', { ...o, pais: nuevo.nombre });
    },
  },
  {
    id: 'provincias',
    tabla: 'provincias',
    titulo: 'Administrar Provincias',
    corto: 'Provincias',
    detalle: 'Provincias de cada país',
    icono: 'map-pin',
    singular: 'provincia',
    prefijo: 'PV',
    largo: 1,
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre', requerido: true },
      { nombre: 'paisId', etiqueta: 'País', tipo: 'select', requerido: true, opciones: opcionesTabla('paises', (p) => p.nombre) },
    ],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'Provincia', valor: (r) => `<strong>${esc(r.nombre)}</strong>` },
      { titulo: 'País', valor: (r) => esc(nombreDe('paises')(r.paisId)) },
      { titulo: 'Localidades', der: true, valor: (r) => String(lista('localidades').filter((l) => l.provinciaId === r.id).length) },
    ],
    validar(v, original) {
      const repetida = lista('provincias').some((p) => p.id !== original?.id && p.paisId === v.paisId && normal(p.nombre) === normal(v.nombre));
      return repetida ? [{ campo: 'nombre', mensaje: 'Ya existe esa provincia en el país elegido.' }] : [];
    },
  },
  {
    id: 'localidades',
    tabla: 'localidades',
    titulo: 'Administrar Localidades',
    corto: 'Localidades',
    detalle: 'Localidades y códigos postales',
    icono: 'map-pin',
    singular: 'localidad',
    prefijo: 'LO',
    largo: 1,
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre', requerido: true },
      {
        nombre: 'provinciaId', etiqueta: 'Provincia', tipo: 'select', requerido: true,
        opciones: opcionesTabla('provincias', (p) => `${p.nombre} (${nombreDe('paises')(p.paisId)})`),
      },
      { nombre: 'codigoPostal', etiqueta: 'Código postal' },
    ],
    columnas: [
      { titulo: 'Código', valor: (r) => esc(r.id) },
      { titulo: 'Localidad', valor: (r) => `<strong>${esc(r.nombre)}</strong>` },
      { titulo: 'Provincia', valor: (r) => esc(nombreDe('provincias')(r.provinciaId)) },
      { titulo: 'País', valor: (r) => esc(nombreDe('paises')(buscarPor('provincias', r.provinciaId)?.paisId)) },
      { titulo: 'C.P.', valor: (r) => esc(r.codigoPostal) },
    ],
    validar(v, original) {
      const repetida = lista('localidades').some((l) => l.id !== original?.id && l.provinciaId === v.provinciaId && normal(l.nombre) === normal(v.nombre));
      return repetida ? [{ campo: 'nombre', mensaje: 'Ya existe esa localidad en la provincia elegida.' }] : [];
    },
  },
];

// ---------------------------------------------------------------------------
// Vista
// ---------------------------------------------------------------------------

export function render(raiz, { params }) {
  raizActual = raiz;
  if (params[0] && SECCIONES.some((s) => s.id === params[0])) seccion = params[0];
  const u = usuarioActual();
  raiz.innerHTML = `
  <div class="panel-app">
    <div class="panel-app__cab"><div><span class="texto-3">Administración · ${esc(u.nombre)} ${esc(u.apellido)}</span><h1 class="titulo-pagina">Alcances de soporte</h1></div>
    <a class="boton boton--contorno" href="#/programacion">${icono('calendar')} Gestionar Programación de Funciones</a></div>
    <div class="layout-lateral">
      <nav class="menu-lateral" role="tablist" aria-label="Secciones de administración">
        ${SECCIONES.map((s) => `<button role="tab" type="button" aria-selected="${seccion === s.id}" data-sec="${s.id}">${icono(s.icono)}<span>${esc(s.corto)}<small>${esc(s.detalle)}</small></span></button>`).join('')}
      </nav>
      <div id="seccion"></div>
    </div>
  </div>`;
  raiz.querySelectorAll('[data-sec]').forEach((b) =>
    b.addEventListener('click', () => {
      seccion = b.dataset.sec;
      raiz.querySelectorAll('[data-sec]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      history.replaceState(null, '', '#/admin/' + seccion);
      pintarSeccion();
    })
  );
  pintarSeccion();
}

export function alActualizar() {
  if (!raizActual?.isConnected || document.querySelector('.modal-fondo')) return;
  pintarSeccion();
}

function secActual() {
  return SECCIONES.find((s) => s.id === seccion) || SECCIONES[0];
}

function textoBusqueda(sec, r) {
  return sec.columnas.map((c) => c.valor(r).replace(/<[^>]+>/g, ' ')).join(' ').toLowerCase();
}

function pintarSeccion() {
  const c = raizActual.querySelector('#seccion');
  const sec = secActual();
  const texto = busquedas[sec.id] || '';
  const t = normal(texto);
  const regs = lista(sec.tabla).filter((r) => !t || textoBusqueda(sec, r).includes(t));
  const sinTabla = !Array.isArray(db[sec.tabla]);
  c.innerHTML = `
    <div class="pila">
      <div class="fila fila--entre">
        <div><h2 class="panel__titulo" style="margin:0">${esc(sec.titulo)}</h2>
        <p class="texto-3 pequeno">Registrar, modificar y consultar · ${regs.length} de ${lista(sec.tabla).length} ${lista(sec.tabla).length === 1 ? 'registro' : 'registros'}</p></div>
        <div class="fila">
          <input class="entrada" id="b-admin" type="search" placeholder="Buscar…" value="${esc(texto)}" style="max-width:260px" aria-label="Buscar en ${esc(sec.corto)}">
          <button class="boton boton--oro" type="button" id="nuevo">${icono('plus')} Registrar ${esc(sec.singular)}</button>
        </div>
      </div>
      ${sinTabla ? nota(`El servidor no devolvió la tabla <code>${esc(sec.tabla)}</code>. Al registrar el primer dato se crea su archivo.`, 'alerta') : ''}
      <div class="tabla-envoltorio"><table class="tabla tabla-admin">
        <thead><tr>${sec.columnas.map((col) => `<th${col.der ? ' class="der"' : ''}>${esc(col.titulo)}</th>`).join('')}<th><span class="oculto-visual">Acciones</span></th></tr></thead>
        <tbody>${
          regs
            .map(
              (r) => `<tr>${sec.columnas.map((col) => `<td${col.der ? ' class="der"' : ''}>${col.valor(r)}</td>`).join('')}
              <td class="tabla-admin__acciones">
                <button class="boton boton--fantasma boton--chico" type="button" data-editar="${esc(r.id)}">${icono('settings')} Modificar</button>
                ${(sec.acciones || []).map((a, i) => `<button class="boton boton--fantasma boton--chico" type="button" data-accion="${i}" data-id="${esc(r.id)}">${icono(a.icono(r))} ${esc(a.texto(r))}</button>`).join('')}
              </td></tr>`
            )
            .join('') || `<tr><td colspan="${sec.columnas.length + 1}" class="texto-3">No hay registros${t ? ' que coincidan con la búsqueda' : ''}.</td></tr>`
        }</tbody></table></div>
    </div>`;
  c.querySelector('#b-admin').addEventListener('input', (e) => {
    busquedas[sec.id] = e.target.value;
    pintarSeccion();
    const n = raizActual.querySelector('#b-admin');
    n.focus();
    n.setSelectionRange(n.value.length, n.value.length);
  });
  c.querySelector('#nuevo').addEventListener('click', () => dialogoRegistro(sec, null));
  c.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => dialogoRegistro(sec, buscarPor(sec.tabla, b.dataset.editar))));
  c.querySelectorAll('[data-accion]').forEach((b) =>
    b.addEventListener('click', () => sec.acciones[Number(b.dataset.accion)].ejecutar(buscarPor(sec.tabla, b.dataset.id)))
  );
}

// ---------------------------------------------------------------------------
// Formulario genérico (registrar / modificar)
// ---------------------------------------------------------------------------

function campoHtml(def, valor) {
  const id = 'adm-' + def.nombre;
  const req = def.requerido ? ' <span aria-hidden="true">*</span>' : '';
  const ayuda = def.ayuda ? `<span class="ayuda pequeno texto-3">${esc(def.ayuda)}</span>` : '';
  let control;
  if (def.tipo === 'select') {
    const ops = def.opciones();
    // Si el valor guardado ya no está entre las opciones (dato anterior), se conserva igual
    if (valor && !ops.some(([v]) => v === valor)) ops.unshift([valor, `${valor} (actual)`]);
    control = `<select class="entrada" id="${id}"><option value="">Elegir…</option>${ops.map(([v, txt]) => `<option value="${esc(v)}" ${v === valor ? 'selected' : ''}>${esc(txt)}</option>`).join('')}</select>`;
  } else if (def.tipo === 'area') {
    control = `<textarea class="entrada" id="${id}" rows="3">${esc(valor)}</textarea>`;
  } else {
    const tipo = { numero: 'number', fecha: 'date', email: 'email' }[def.tipo] || 'text';
    const extra = def.tipo === 'numero' ? `${def.min !== undefined ? ` min="${def.min}"` : ''}${def.max !== undefined ? ` max="${def.max}"` : ''} step="1" inputmode="numeric"` : '';
    control = `<input class="entrada" id="${id}" type="${tipo}" value="${esc(valor)}"${extra}>`;
  }
  return `<div class="campo${def.tipo === 'area' ? ' campo--ancho' : ''}"><label for="${id}">${esc(def.etiqueta)}${req}</label>${control}${ayuda}</div>`;
}

function leerValores(sec, modal) {
  const v = {};
  for (const def of sec.campos) {
    const raw = modal.querySelector('#adm-' + def.nombre).value;
    v[def.nombre] = def.tipo === 'numero' ? (raw === '' ? '' : Number(raw)) : raw.trim();
  }
  return sec.preparar ? sec.preparar(v) : v;
}

/** Validaciones comunes de la configuración (obligatorios, números, formato y unicidad) + las propias de la sección */
function validarRegistro(sec, v, original) {
  const errores = [];
  for (const def of sec.campos) {
    const x = v[def.nombre];
    if (def.requerido && (x === '' || x === undefined)) {
      errores.push({ campo: def.nombre, mensaje: 'Dato obligatorio.' });
      continue;
    }
    if (x === '' || x === undefined) continue;
    if (def.tipo === 'numero') {
      if (!Number.isInteger(x)) errores.push({ campo: def.nombre, mensaje: 'Ingresá un número entero.' });
      else if (def.min !== undefined && x < def.min) errores.push({ campo: def.nombre, mensaje: `Debe ser como mínimo ${def.min}.` });
      else if (def.max !== undefined && x > def.max) errores.push({ campo: def.nombre, mensaje: `Debe ser como máximo ${def.max}.` });
    }
    if (def.tipo === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) errores.push({ campo: def.nombre, mensaje: 'Correo electrónico inválido.' });
    if (def.patron && !def.patron.test(x)) errores.push({ campo: def.nombre, mensaje: def.mensajePatron || 'Formato inválido.' });
    if (def.unico && lista(sec.tabla).some((r) => r.id !== original?.id && normal(r[def.nombre]) === normal(x)))
      errores.push({ campo: def.nombre, mensaje: `Ya existe otro registro con ese ${def.etiqueta.toLowerCase()}.` });
  }
  return errores.concat(sec.validar ? sec.validar(v, original) : []);
}

function mostrarErrores(modal, sec, errores) {
  for (const def of sec.campos) errorCampo(modal.querySelector('#adm-' + def.nombre), '');
  modal.querySelector('#adm-errores').innerHTML = '';
  const generales = [];
  for (const e of errores) {
    const input = modal.querySelector('#adm-' + e.campo);
    if (input && !input.getAttribute('aria-invalid')) errorCampo(input, e.mensaje);
    else generales.push(e.mensaje);
  }
  // Los errores de reglas (por ejemplo funciones programadas) se muestran también arriba
  const reglas = errores.filter((e) => e.campo === 'estado').map((e) => e.mensaje);
  const todos = [...new Set([...reglas, ...generales])];
  if (todos.length) modal.querySelector('#adm-errores').innerHTML = nota(todos.map(esc).join('<br>'), 'error', 'Revisá los datos');
  modal.querySelector('[aria-invalid="true"]')?.focus();
}

function dialogoRegistro(sec, original) {
  const valores = {};
  for (const def of sec.campos) valores[def.nombre] = original ? original[def.nombre] ?? '' : def.porDefecto ?? '';
  const futuras = sec.id === 'salas' && original ? funcionesFuturasDeSala(original.id, lista('funciones'), ahora()) : [];
  abrirModal({
    titulo: `${original ? 'Modificar' : 'Registrar'} ${esc(sec.singular)}${original ? ` <span class="texto-3">· ${esc(original.id)}</span>` : ''}`,
    ancho: true,
    cuerpo: `
      <form class="form" id="f-admin" novalidate>
        <div id="adm-errores"></div>
        ${futuras.length ? nota(`Esta sala tiene ${futuras.length} ${futuras.length === 1 ? 'función programada' : 'funciones programadas'}: no se puede inhabilitar hasta reprogramarlas o cancelarlas.`, 'alerta') : ''}
        <div class="fila-campos">${sec.campos.map((def) => campoHtml(def, valores[def.nombre])).join('')}</div>
        <p class="pequeno texto-3">Los campos con * son obligatorios.${original ? '' : ' El código se asigna automáticamente.'}</p>
      </form>`,
    pie: `<button class="boton boton--fantasma" data-cerrar type="button">Cancelar</button>
          <button class="boton boton--oro" id="adm-guardar" type="button">${icono('check')} ${original ? 'Guardar cambios' : 'Registrar'}</button>`,
    alAbrir(modal, cerrar) {
      const boton = modal.querySelector('#adm-guardar');
      const enviar = async () => {
        const v = leerValores(sec, modal);
        const errores = validarRegistro(sec, v, original);
        if (errores.length) return mostrarErrores(modal, sec, errores);
        const registro = original ? { ...original, ...v } : { id: nuevoId(sec.tabla, sec.prefijo, sec.largo), ...v };
        setCargando(boton, true, 'Guardando…');
        try {
          await guardarCambios(
            [sec.tabla, ...(sec.tablasExtra || [])],
            () => {
              reemplazar(sec.tabla, registro);
              sec.alGuardar?.(registro, original);
            },
            `${original ? 'modificación' : 'registro'} de ${sec.singular}`
          );
          aviso(original ? 'Cambios guardados' : `${sec.singular.charAt(0).toUpperCase() + sec.singular.slice(1)} registrado/a`, `${registro.nombre || registro.denominacion || registro.legajo || registro.id} · código ${registro.id}`, 'exito');
          cerrar();
          pintarSeccion();
        } catch (e) {
          setCargando(boton, false);
          aviso('No se pudo guardar', e.message, 'error', 7000);
        }
      };
      boton.addEventListener('click', enviar);
      modal.querySelector('#f-admin').addEventListener('submit', (e) => {
        e.preventDefault();
        enviar();
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Habilitar / inhabilitar sala (con motivo obligatorio)
// ---------------------------------------------------------------------------

function dialogoEstadoSala(sala) {
  const inhabilitar = sala.estado === 'habilitada';
  const futuras = funcionesFuturasDeSala(sala.id, lista('funciones'), ahora());
  const obra = (id) => buscarPor('obras', id)?.nombre || id;
  abrirModal({
    titulo: `${inhabilitar ? 'Inhabilitar' : 'Habilitar'} ${esc(sala.nombre)}`,
    cuerpo: inhabilitar
      ? `${
          futuras.length
            ? nota(
                `No se puede inhabilitar: tiene ${futuras.length} ${futuras.length === 1 ? 'función programada' : 'funciones programadas'}. Reprogramalas a otra sala o cancelalas desde <a href="#/programacion">Programación de funciones</a>.<ul class="pequeno">${futuras
                  .slice(0, 6)
                  .map((f) => `<li>${fechaCorta(f.fecha)} ${f.hora} h · ${esc(obra(f.obraId))}</li>`)
                  .join('')}${futuras.length > 6 ? `<li>y ${futuras.length - 6} más…</li>` : ''}</ul>`,
                'error',
                'Funciones programadas'
              )
            : ''
        }
        <form class="form" id="f-estado" novalidate>
          <div class="campo"><label for="adm-motivo-sala">Motivo de inhabilitación <span aria-hidden="true">*</span></label>
          <input class="entrada" id="adm-motivo-sala" ${futuras.length ? 'disabled' : ''} placeholder="Ej.: mantenimiento de climatización"></div>
        </form>`
      : `<p>La sala vuelve a estar disponible para programar funciones.</p>${sala.motivo ? `<p class="texto-3 pequeno">Motivo de la inhabilitación: ${esc(sala.motivo)}</p>` : ''}`,
    pie: `<button class="boton boton--fantasma" data-cerrar type="button">Volver</button>
          <button class="boton ${inhabilitar ? 'boton--peligro' : 'boton--oro'}" id="adm-estado" type="button" ${inhabilitar && futuras.length ? 'disabled' : ''}>${icono(inhabilitar ? 'ban' : 'circle-check')} ${inhabilitar ? 'Inhabilitar sala' : 'Habilitar sala'}</button>`,
    alAbrir(modal, cerrar) {
      const boton = modal.querySelector('#adm-estado');
      boton.addEventListener('click', async () => {
        const motivoInp = modal.querySelector('#adm-motivo-sala');
        const cambio = inhabilitar ? { estado: 'inhabilitada', motivo: motivoInp.value.trim() } : { estado: 'habilitada', motivo: '' };
        const errores = validarEstadoSala(sala, cambio, lista('funciones'), ahora());
        if (errores.length) {
          if (motivoInp) errorCampo(motivoInp, errores.find((e) => e.campo === 'motivo')?.mensaje || '');
          if (errores.some((e) => e.campo !== 'motivo')) aviso('No se puede inhabilitar', errores.find((e) => e.campo !== 'motivo').mensaje, 'error', 7000);
          return;
        }
        setCargando(boton, true, 'Guardando…');
        try {
          await guardarCambios(['salas'], () => reemplazar('salas', { ...sala, ...cambio }), inhabilitar ? 'inhabilitación de sala' : 'habilitación de sala');
          aviso(inhabilitar ? 'Sala inhabilitada' : 'Sala habilitada', inhabilitar ? cambio.motivo : `${sala.nombre} disponible para programar funciones.`, 'exito');
          cerrar();
          pintarSeccion();
        } catch (e) {
          setCargando(boton, false);
          aviso('No se pudo guardar', e.message, 'error', 7000);
        }
      });
    },
  });
}
