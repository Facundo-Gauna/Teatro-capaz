// Gestionar Programación de Funciones (permiso "admin"):
// registrar una función (obra, sala habilitada, fecha y hora, precios por sector),
// reprogramarla (las entradas vendidas conservan la función y su ubicación) o cancelarla.
// Las validaciones están en programacion-reglas.js. La cartelera y la venta solo muestran
// funciones "programadas", así que una función cancelada deja de ofrecerse.
import { db, idx, nuevoId, usuarioActual } from '../estado.js';
import { hoyIso, horaActual, precio } from '../reglas.js';
import { icono, esc, etiqueta, nota, aviso, abrirModal, errorCampo, setCargando, fechaMedia, pesos, numero } from '../ui.js';
import { validarFuncion, validarCancelacion, puedeModificarse, duracionDe } from '../programacion-reglas.js';
import { guardarCambios } from './admin.js';

let raizActual = null;
const filtro = { estado: 'programada', sala: '', texto: '' };

const ahora = () => `${hoyIso()} ${horaActual()}`;
const lista = (t) => db[t] || [];
const obraDe = (f) => idx.obras?.get(f.obraId) || lista('obras').find((o) => o.id === f.obraId);
const salaDe = (id) => idx.salas?.get(id) || lista('salas').find((s) => s.id === id);

function estadoVisible(f) {
  if (f.estado === 'cancelada') return 'cancelada';
  if (f.estado === 'finalizada' || `${f.fecha} ${f.hora}` <= ahora()) return 'realizada';
  return 'programada';
}
const ETIQUETA = { programada: ['Programada', 'exito'], realizada: ['Realizada', 'info'], cancelada: ['Cancelada', 'error'] };

function vendidas(funcionId) {
  return (idx.entradasPorFuncion?.get(funcionId) || []).filter((e) => e.estado === 'valida' || e.estado === 'usada').length;
}

export function render(raiz) {
  raizActual = raiz;
  const u = usuarioActual();
  raiz.innerHTML = `
  <div class="panel-app">
    <div class="panel-app__cab"><div><span class="texto-3">Administración · ${esc(u.nombre)} ${esc(u.apellido)}</span><h1 class="titulo-pagina">Gestionar Programación de Funciones</h1></div>
    <div class="fila"><a class="boton boton--fantasma" href="#/admin">${icono('arrow-left')} Alcances de soporte</a>
    <button class="boton boton--oro" type="button" id="nueva">${icono('plus')} Registrar función</button></div></div>
    <div id="programacion"></div>
  </div>`;
  raiz.querySelector('#nueva').addEventListener('click', () => dialogoFuncion(null));
  pintar();
}

export function alActualizar() {
  if (!raizActual?.isConnected || document.querySelector('.modal-fondo')) return;
  pintar();
}

function pintar() {
  const c = raizActual.querySelector('#programacion');
  const t = filtro.texto.trim().toLowerCase();
  const todas = lista('funciones');
  const filas = todas
    .filter((f) => {
      const ev = estadoVisible(f);
      if (filtro.estado && ev !== filtro.estado) return false;
      if (filtro.sala && f.salaId !== filtro.sala) return false;
      if (t && !`${obraDe(f)?.nombre || ''} ${f.id}`.toLowerCase().includes(t)) return false;
      return true;
    })
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora) * (filtro.estado === 'programada' ? 1 : -1));
  const cuenta = (e) => todas.filter((f) => estadoVisible(f) === e).length;
  c.innerHTML = `
    <div class="pila">
      <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr));margin:0">
        <div class="kpi"><small>Programadas</small><b>${cuenta('programada')}</b><span>a la venta en la cartelera</span></div>
        <div class="kpi"><small>Realizadas</small><b>${cuenta('realizada')}</b><span>funciones pasadas</span></div>
        <div class="kpi"><small>Canceladas</small><b>${cuenta('cancelada')}</b><span>no se muestran ni se venden</span></div>
      </div>
      <div class="fila">
        <input class="entrada" id="p-texto" type="search" placeholder="Buscar por obra o código" value="${esc(filtro.texto)}" style="max-width:280px" aria-label="Buscar función">
        <select class="entrada" id="p-estado" style="max-width:190px" aria-label="Filtrar por estado">
          ${[['programada', 'Programadas'], ['realizada', 'Realizadas'], ['cancelada', 'Canceladas'], ['', 'Todas']].map(([v, txt]) => `<option value="${v}" ${filtro.estado === v ? 'selected' : ''}>${txt}</option>`).join('')}
        </select>
        <select class="entrada" id="p-sala" style="max-width:190px" aria-label="Filtrar por sala"><option value="">Todas las salas</option>
          ${lista('salas').map((s) => `<option value="${s.id}" ${filtro.sala === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select>
      </div>
      <div class="tabla-envoltorio"><table class="tabla tabla-admin">
        <thead><tr><th>Código</th><th>Fecha y hora</th><th>Obra</th><th>Sala</th><th>Estado</th><th class="der">Vendidas</th><th class="der">Desde</th><th><span class="oculto-visual">Acciones</span></th></tr></thead>
        <tbody>${
          filas
            .map((f) => {
              const o = obraDe(f);
              const s = salaDe(f.salaId);
              const ev = estadoVisible(f);
              const ps = lista('sectores').map((se) => precio(f.id, se.id)).filter(Boolean);
              const editable = puedeModificarse(f, ahora()).puede;
              return `<tr><td>${esc(f.id)}</td><td>${esc(fechaMedia(f.fecha))}<br><span class="pequeno texto-3">${f.hora} h · ${duracionDe(o)} min</span></td>
                <td><strong>${esc(o?.nombre || f.obraId)}</strong></td>
                <td>${esc(s?.nombre || f.salaId)}${s && s.estado !== 'habilitada' ? `<br>${etiqueta(['Sala inhabilitada', 'alerta'])}` : ''}</td>
                <td>${etiqueta(ETIQUETA[ev])}${f.estado === 'cancelada' && f.motivo ? `<br><span class="pequeno texto-3">${esc(f.motivo)}</span>` : ''}</td>
                <td class="der">${numero(vendidas(f.id))}</td><td class="der">${ps.length ? pesos(Math.min(...ps)) : '—'}</td>
                <td class="tabla-admin__acciones">${
                  editable
                    ? `<button class="boton boton--fantasma boton--chico" type="button" data-reprogramar="${f.id}">${icono('calendar-sync')} Reprogramar</button>
                       <button class="boton boton--fantasma boton--chico" type="button" data-cancelar="${f.id}">${icono('ban')} Cancelar</button>`
                    : ''
                }</td></tr>`;
            })
            .join('') || '<tr><td colspan="8" class="texto-3">No hay funciones con esos filtros.</td></tr>'
        }</tbody></table></div>
    </div>`;
  const reenfocar = (sel) => {
    const n = raizActual.querySelector(sel);
    n.focus();
    if (n.setSelectionRange) n.setSelectionRange(n.value.length, n.value.length);
  };
  c.querySelector('#p-texto').addEventListener('input', (e) => {
    filtro.texto = e.target.value;
    pintar();
    reenfocar('#p-texto');
  });
  c.querySelector('#p-estado').addEventListener('change', (e) => {
    filtro.estado = e.target.value;
    pintar();
  });
  c.querySelector('#p-sala').addEventListener('change', (e) => {
    filtro.sala = e.target.value;
    pintar();
  });
  c.querySelectorAll('[data-reprogramar]').forEach((b) => b.addEventListener('click', () => dialogoFuncion(idx.funciones.get(b.dataset.reprogramar))));
  c.querySelectorAll('[data-cancelar]').forEach((b) => b.addEventListener('click', () => dialogoCancelar(idx.funciones.get(b.dataset.cancelar))));
}

// ---------------------------------------------------------------------------
// Registrar / reprogramar
// ---------------------------------------------------------------------------

/** Precios sugeridos: los de la última función de la misma obra */
function preciosSugeridos(obraId) {
  const ultima = lista('funciones')
    .filter((f) => f.obraId === obraId)
    .sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora))[0];
  return Object.fromEntries(lista('sectores').map((s) => [s.id, ultima ? precio(ultima.id, s.id) : '']));
}

function dialogoFuncion(original) {
  const reprogramar = !!original;
  const salasHab = lista('salas').filter((s) => s.estado === 'habilitada');
  const n = reprogramar ? vendidas(original.id) : 0;
  const o = reprogramar ? obraDe(original) : null;
  abrirModal({
    titulo: reprogramar ? `Reprogramar función ${esc(original.id)}` : 'Registrar función',
    ancho: true,
    cuerpo: `
      <form class="form" id="f-funcion" novalidate>
        <div id="p-errores"></div>
        ${reprogramar ? nota(`${esc(o?.nombre || original.obraId)} · actualmente el ${esc(fechaMedia(original.fecha))} a las ${original.hora} h en ${esc(salaDe(original.salaId)?.nombre || original.salaId)}.${n ? ` Las ${numero(n)} entradas vendidas conservan la función y la ubicación; avisá a los compradores del cambio.` : ''}`, n ? 'alerta' : 'info') : ''}
        <div class="fila-campos">
          ${
            reprogramar
              ? ''
              : `<div class="campo"><label for="p-obra">Obra de teatro *</label><select class="entrada" id="p-obra"><option value="">Elegir…</option>
              ${lista('obras').map((x) => `<option value="${x.id}">${esc(x.nombre)} (${duracionDe(x)} min)</option>`).join('')}</select></div>`
          }
          <div class="campo"><label for="p-sala">Sala habilitada *</label><select class="entrada" id="p-sala"><option value="">Elegir…</option>
            ${salasHab.map((s) => `<option value="${s.id}" ${original?.salaId === s.id ? 'selected' : ''}>${esc(s.nombre)} · ${numero(s.capacidad)} ubic.</option>`).join('')}</select></div>
          <div class="campo"><label for="p-fecha">Fecha *</label><input class="entrada" id="p-fecha" type="date" min="${hoyIso()}" value="${original?.fecha || ''}"></div>
          <div class="campo"><label for="p-hora">Hora *</label><input class="entrada" id="p-hora" type="time" value="${original?.hora || '21:00'}"></div>
        </div>
        ${
          reprogramar
            ? ''
            : `<fieldset class="campo campo--ancho"><legend>Precios por sector *</legend><div class="fila-campos">
          ${lista('sectores').map((s) => `<div class="campo"><label for="precio-${s.id}">${esc(s.nombre)}</label><input class="entrada" id="precio-${s.id}" type="number" min="1" step="500" inputmode="numeric"></div>`).join('')}
          </div></fieldset>`
        }
        <p class="pequeno texto-3">No se permiten dos funciones superpuestas en la misma sala (se usa la duración de la obra; si no está cargada, 2 horas).</p>
      </form>`,
    pie: `<button class="boton boton--fantasma" data-cerrar type="button">Volver</button>
          <button class="boton boton--oro" id="p-guardar" type="button">${icono('check')} ${reprogramar ? 'Reprogramar' : 'Registrar función'}</button>`,
    alAbrir(modal, cerrar) {
      const $ = (id) => modal.querySelector('#' + id);
      $('p-obra')?.addEventListener('change', (e) => {
        const sug = preciosSugeridos(e.target.value);
        for (const [sid, p] of Object.entries(sug)) if (p && !$('precio-' + sid).value) $('precio-' + sid).value = p;
      });
      $('p-guardar').addEventListener('click', async () => {
        const propuesta = {
          obraId: reprogramar ? original.obraId : $('p-obra').value,
          salaId: $('p-sala').value,
          fecha: $('p-fecha').value,
          hora: $('p-hora').value,
          precios: reprogramar ? {} : Object.fromEntries(lista('sectores').map((s) => [s.id, $('precio-' + s.id).value])),
        };
        const errores = validarFuncion(propuesta, { funciones: lista('funciones'), obras: lista('obras'), salas: lista('salas'), sectores: lista('sectores') }, {
          ahora: ahora(),
          excluirId: original?.id || '',
          validarPrecios: !reprogramar,
        });
        const ids = { obraId: 'p-obra', salaId: 'p-sala', fecha: 'p-fecha', hora: 'p-hora' };
        modal.querySelectorAll('.entrada').forEach((i) => errorCampo(i, ''));
        $('p-errores').innerHTML = '';
        if (errores.length) {
          for (const e of errores) {
            const inp = $(ids[e.campo] || e.campo);
            if (inp && !inp.getAttribute('aria-invalid')) errorCampo(inp, e.mensaje);
          }
          $('p-errores').innerHTML = nota(errores.map((e) => esc(e.mensaje)).join('<br>'), 'error', 'No se puede guardar la función');
          modal.querySelector('[aria-invalid="true"]')?.focus();
          return;
        }
        const boton = $('p-guardar');
        setCargando(boton, true, 'Guardando…');
        try {
          let f;
          if (reprogramar) {
            f = { ...original, salaId: propuesta.salaId, fecha: propuesta.fecha, hora: propuesta.hora };
            await guardarCambios(['funciones'], () => (db.funciones[db.funciones.findIndex((x) => x.id === f.id)] = f), 'reprogramación de función');
          } else {
            f = { id: nuevoId('funciones', 'F', 2), obraId: propuesta.obraId, salaId: propuesta.salaId, fecha: propuesta.fecha, hora: propuesta.hora, estado: 'programada', imagen: '', motivo: '' };
            await guardarCambios(['funciones', 'preciosFuncion'], () => {
              db.funciones.push(f);
              for (const s of lista('sectores')) db.preciosFuncion.push({ funcionId: f.id, sectorId: s.id, precio: Math.round(Number(propuesta.precios[s.id])) });
            }, 'registro de función');
          }
          const obra = obraDe(f);
          aviso(reprogramar ? 'Función reprogramada' : 'Función registrada', `${obra?.nombre || f.obraId} · ${fechaMedia(f.fecha)} ${f.hora} h · ${salaDe(f.salaId)?.nombre}`, 'exito');
          cerrar();
          pintar();
        } catch (e) {
          setCargando(boton, false);
          aviso('No se pudo guardar', e.message, 'error', 7000);
        }
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Cancelar
// ---------------------------------------------------------------------------

function dialogoCancelar(funcion) {
  const n = vendidas(funcion.id);
  const o = obraDe(funcion);
  abrirModal({
    titulo: `Cancelar función ${esc(funcion.id)}`,
    cuerpo: `
      <p><strong>${esc(o?.nombre || funcion.obraId)}</strong> · ${esc(fechaMedia(funcion.fecha))} ${funcion.hora} h · ${esc(salaDe(funcion.salaId)?.nombre || funcion.salaId)}</p>
      ${nota('La función deja de mostrarse en la cartelera y no se pueden vender más entradas.', 'info')}
      ${n ? nota(`Hay ${numero(n)} entradas vendidas: quedan registradas para gestionar el reintegro o la reprogramación con cada comprador.`, 'alerta', 'Entradas vendidas') : ''}
      <form class="form" id="f-cancelar" novalidate>
        <div class="campo"><label for="p-motivo">Motivo de la cancelación *</label><input class="entrada" id="p-motivo" placeholder="Ej.: enfermedad de un integrante del elenco"></div>
      </form>`,
    pie: `<button class="boton boton--fantasma" data-cerrar type="button">Volver</button>
          <button class="boton boton--peligro" id="p-cancelar" type="button">${icono('ban')} Cancelar función</button>`,
    alAbrir(modal, cerrar) {
      const boton = modal.querySelector('#p-cancelar');
      boton.addEventListener('click', async () => {
        const inp = modal.querySelector('#p-motivo');
        const motivo = inp.value.trim();
        const errores = validarCancelacion(funcion, motivo, ahora());
        errorCampo(inp, errores.find((e) => e.campo === 'motivo')?.mensaje || '');
        const otro = errores.find((e) => e.campo !== 'motivo');
        if (otro) aviso('No se puede cancelar', otro.mensaje, 'error');
        if (errores.length) return;
        setCargando(boton, true, 'Cancelando…');
        try {
          const f = { ...funcion, estado: 'cancelada', motivo };
          await guardarCambios(['funciones'], () => (db.funciones[db.funciones.findIndex((x) => x.id === f.id)] = f), 'cancelación de función');
          aviso('Función cancelada', `${o?.nombre || funcion.obraId} · ${fechaMedia(funcion.fecha)}`, 'exito');
          cerrar();
          pintar();
        } catch (e) {
          setCargando(boton, false);
          aviso('No se pudo cancelar', e.message, 'error', 7000);
        }
      });
    },
  });
}
