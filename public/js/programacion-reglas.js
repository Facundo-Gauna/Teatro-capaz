// Reglas de la programación de funciones (alcance "Gestionar Programación de Funciones").
// Funciones puras: reciben los datos por parámetro y no dependen del estado global,
// así se pueden probar con node:test (test/programacion.test.mjs).

export const DURACION_POR_DEFECTO = 120; // minutos, si la obra no tiene duración cargada
export const ESTADOS_ACTIVOS = ['programada'];

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Minutos absolutos (sin husos ni horario de verano) de una fecha "AAAA-MM-DD" y hora "HH:MM" */
export function minutos(fecha, hora) {
  const [a, m, d] = fecha.split('-').map(Number);
  const [h, mi] = hora.split(':').map(Number);
  return Date.UTC(a, m - 1, d, h, mi) / 60000;
}

export function duracionDe(obra) {
  const n = Number(obra?.duracion);
  return n > 0 ? n : DURACION_POR_DEFECTO;
}

/** Intervalo [inicio, fin) que ocupa una función en su sala */
export function intervalo(funcion, obra) {
  const inicio = minutos(funcion.fecha, funcion.hora);
  return { inicio, fin: inicio + duracionDe(obra) };
}

export function seSuperponen(a, b) {
  return a.inicio < b.fin && b.inicio < a.fin;
}

/**
 * Funciones activas de la misma sala cuyo horario se superpone con la propuesta.
 * Las canceladas no ocupan la sala. excluirId: la función que se está reprogramando.
 */
export function choquesDeHorario(propuesta, { funciones = [], obras = [] }, excluirId = '') {
  const obra = (id) => obras.find((o) => o.id === id);
  const propio = intervalo(propuesta, obra(propuesta.obraId));
  return funciones.filter(
    (f) =>
      f.id !== excluirId &&
      f.salaId === propuesta.salaId &&
      f.estado !== 'cancelada' &&
      seSuperponen(propio, intervalo(f, obra(f.obraId)))
  );
}

/**
 * Valida el registro o la reprogramación de una función.
 * propuesta: { obraId, salaId, fecha, hora, precios: { [sectorId]: número } }
 * datos: { funciones, obras, salas, sectores }
 * opciones: { ahora: "AAAA-MM-DD HH:MM", excluirId, validarPrecios }
 * Devuelve una lista de errores { campo, mensaje } (vacía si es válida).
 */
export function validarFuncion(propuesta, datos, { ahora, excluirId = '', validarPrecios = true } = {}) {
  const errores = [];
  const { obras = [], salas = [], sectores = [] } = datos;
  const obra = obras.find((o) => o.id === propuesta.obraId);
  const sala = salas.find((s) => s.id === propuesta.salaId);
  if (!obra) errores.push({ campo: 'obraId', mensaje: 'Elegí la obra de teatro.' });
  if (!sala) errores.push({ campo: 'salaId', mensaje: 'Elegí la sala.' });
  else if (sala.estado !== 'habilitada')
    errores.push({ campo: 'salaId', mensaje: `La sala ${sala.nombre} está inhabilitada${sala.motivo ? ` (${sala.motivo})` : ''}.` });

  const fechaOk = RE_FECHA.test(propuesta.fecha || '');
  const horaOk = RE_HORA.test(propuesta.hora || '');
  if (!fechaOk) errores.push({ campo: 'fecha', mensaje: 'Indicá la fecha de la función.' });
  if (!horaOk) errores.push({ campo: 'hora', mensaje: 'Indicá la hora de la función (HH:MM).' });
  if (fechaOk && horaOk && ahora && `${propuesta.fecha} ${propuesta.hora}` <= ahora)
    errores.push({ campo: 'fecha', mensaje: 'La fecha y hora deben ser posteriores al momento actual.' });

  if (validarPrecios) {
    for (const s of sectores) {
      const p = Number(propuesta.precios?.[s.id]);
      if (!Number.isFinite(p) || p <= 0) errores.push({ campo: 'precio-' + s.id, mensaje: `Precio inválido para ${s.nombre}.` });
    }
  }

  if (obra && sala && fechaOk && horaOk) {
    const choques = choquesDeHorario(propuesta, datos, excluirId);
    if (choques.length) {
      const c = choques[0];
      const otra = obras.find((o) => o.id === c.obraId);
      errores.push({
        campo: 'hora',
        mensaje: `Se superpone con "${otra?.nombre || c.obraId}" en ${sala.nombre} el ${c.fecha} a las ${c.hora} h.`,
      });
    }
  }
  return errores;
}

/** Una función se puede reprogramar o cancelar si está programada y todavía no empezó */
export function puedeModificarse(funcion, ahora) {
  if (!funcion) return { puede: false, motivo: 'La función no existe.' };
  if (funcion.estado === 'cancelada') return { puede: false, motivo: 'La función ya está cancelada.' };
  if (funcion.estado !== 'programada') return { puede: false, motivo: 'La función ya finalizó.' };
  if (ahora && `${funcion.fecha} ${funcion.hora}` <= ahora) return { puede: false, motivo: 'La función ya comenzó o se realizó.' };
  return { puede: true, motivo: '' };
}

export function validarCancelacion(funcion, motivo, ahora) {
  const errores = [];
  const p = puedeModificarse(funcion, ahora);
  if (!p.puede) errores.push({ campo: 'funcion', mensaje: p.motivo });
  if (!String(motivo || '').trim()) errores.push({ campo: 'motivo', mensaje: 'Indicá el motivo de la cancelación.' });
  return errores;
}

/** Funciones programadas a futuro en una sala (impiden inhabilitarla) */
export function funcionesFuturasDeSala(salaId, funciones = [], ahora = '') {
  return funciones
    .filter((f) => f.salaId === salaId && f.estado === 'programada' && `${f.fecha} ${f.hora}` > ahora)
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

/**
 * Valida el cambio de estado de una sala.
 * Inhabilitar exige motivo y que la sala no tenga funciones programadas a futuro.
 */
export function validarEstadoSala(sala, { estado, motivo }, funciones = [], ahora = '') {
  const errores = [];
  if (estado === 'inhabilitada') {
    if (!String(motivo || '').trim()) errores.push({ campo: 'motivo', mensaje: 'El motivo de inhabilitación es obligatorio.' });
    const futuras = sala?.id ? funcionesFuturasDeSala(sala.id, funciones, ahora) : [];
    if (futuras.length)
      errores.push({
        campo: 'estado',
        mensaje: `La sala tiene ${futuras.length} ${futuras.length === 1 ? 'función programada' : 'funciones programadas'}. Reprogramalas o cancelalas antes de inhabilitarla.`,
      });
  } else if (estado !== 'habilitada') {
    errores.push({ campo: 'estado', mensaje: 'Estado de sala inválido.' });
  }
  return errores;
}
