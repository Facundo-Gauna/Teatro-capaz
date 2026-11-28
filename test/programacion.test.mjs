// Pruebas de las reglas de programación de funciones (node --test test/programacion.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validarFuncion, choquesDeHorario, puedeModificarse, validarCancelacion, validarEstadoSala, funcionesFuturasDeSala, duracionDe,
} from '../public/js/programacion-reglas.js';

const obras = [
  { id: 'O1', nombre: 'El Último Telón', duracion: 95 },
  { id: 'O2', nombre: 'Sin duración', duracion: 0 },
];
const salas = [
  { id: 'SA1', nombre: 'Sala 1', estado: 'habilitada', motivo: '' },
  { id: 'SA5', nombre: 'Sala 5', estado: 'inhabilitada', motivo: 'Mantenimiento' },
];
const sectores = [{ id: 'SE1', nombre: 'Platea' }, { id: 'SE2', nombre: 'Palco' }];
const funciones = [
  { id: 'F01', obraId: 'O1', salaId: 'SA1', fecha: '2030-05-10', hora: '21:00', estado: 'programada' },
  { id: 'F02', obraId: 'O2', salaId: 'SA1', fecha: '2030-05-11', hora: '18:00', estado: 'programada' },
  { id: 'F03', obraId: 'O1', salaId: 'SA1', fecha: '2030-05-12', hora: '21:00', estado: 'cancelada' },
];
const datos = { funciones, obras, salas, sectores };
const AHORA = '2030-01-01 10:00';
const precios = { SE1: 30000, SE2: 25000 };
const base = { obraId: 'O1', salaId: 'SA1', fecha: '2030-06-01', hora: '21:00', precios };

test('una función válida no tiene errores', () => {
  assert.deepEqual(validarFuncion(base, datos, { ahora: AHORA }), []);
});

test('rechaza sala inhabilitada con el motivo', () => {
  const e = validarFuncion({ ...base, salaId: 'SA5' }, datos, { ahora: AHORA });
  assert.deepEqual(e, [{ campo: 'salaId', mensaje: 'La sala Sala 5 está inhabilitada (Mantenimiento).' }]);
});

test('exige obra, sala, fecha, hora y precios', () => {
  const e = validarFuncion({ obraId: '', salaId: '', fecha: '', hora: '25:00', precios: { SE1: 0 } }, datos, { ahora: AHORA });
  assert.deepEqual(e.map((x) => x.campo), ['obraId', 'salaId', 'fecha', 'hora', 'precio-SE1', 'precio-SE2']);
});

test('rechaza fecha y hora en el pasado', () => {
  const e = validarFuncion({ ...base, fecha: '2029-12-31' }, datos, { ahora: AHORA });
  assert.equal(e.length, 1);
  assert.equal(e[0].mensaje, 'La fecha y hora deben ser posteriores al momento actual.');
});

test('detecta choque de horario usando la duración de la obra (95 min)', () => {
  // F01: 21:00 a 22:35
  const choca = validarFuncion({ ...base, fecha: '2030-05-10', hora: '22:30' }, datos, { ahora: AHORA });
  assert.deepEqual(choca, [{ campo: 'hora', mensaje: 'Se superpone con "El Último Telón" en Sala 1 el 2030-05-10 a las 21:00 h.' }]);
  // La propuesta (95 min) que empieza 19:30 termina 21:05 → choca
  assert.equal(choquesDeHorario({ ...base, fecha: '2030-05-10', hora: '19:30' }, datos).length, 1);
  // Termina justo cuando empieza la otra → no choca
  assert.equal(choquesDeHorario({ ...base, fecha: '2030-05-10', hora: '19:25' }, datos).length, 0);
  assert.equal(choquesDeHorario({ ...base, fecha: '2030-05-10', hora: '22:35' }, datos).length, 0);
});

test('sin duración cargada se toman 2 horas', () => {
  assert.equal(duracionDe(obras[1]), 120);
  // F02 (O2) 18:00 a 20:00
  assert.equal(choquesDeHorario({ ...base, fecha: '2030-05-11', hora: '19:59' }, datos).length, 1);
  assert.equal(choquesDeHorario({ ...base, fecha: '2030-05-11', hora: '20:00' }, datos).length, 0);
});

test('otra sala o función cancelada no generan choque', () => {
  assert.equal(choquesDeHorario({ ...base, salaId: 'SA2', fecha: '2030-05-10', hora: '21:00' }, datos).length, 0);
  assert.equal(choquesDeHorario({ ...base, fecha: '2030-05-12', hora: '21:00' }, datos).length, 0);
});

test('al reprogramar no choca consigo misma', () => {
  const p = { ...base, fecha: '2030-05-10', hora: '21:30' };
  assert.equal(validarFuncion(p, datos, { ahora: AHORA, excluirId: 'F01' }).length, 0);
  assert.equal(validarFuncion(p, datos, { ahora: AHORA }).length, 1);
});

test('solo se modifican funciones programadas y futuras', () => {
  assert.equal(puedeModificarse(funciones[0], AHORA).puede, true);
  assert.deepEqual(puedeModificarse(funciones[2], AHORA), { puede: false, motivo: 'La función ya está cancelada.' });
  assert.deepEqual(puedeModificarse({ ...funciones[0], estado: 'finalizada' }, AHORA), { puede: false, motivo: 'La función ya finalizó.' });
  assert.equal(puedeModificarse(funciones[0], '2030-05-10 21:00').puede, false);
});

test('cancelar exige motivo', () => {
  assert.deepEqual(validarCancelacion(funciones[0], '  ', AHORA), [{ campo: 'motivo', mensaje: 'Indicá el motivo de la cancelación.' }]);
  assert.deepEqual(validarCancelacion(funciones[0], 'Enfermedad del elenco', AHORA), []);
});

test('inhabilitar sala exige motivo y que no tenga funciones futuras', () => {
  assert.deepEqual(funcionesFuturasDeSala('SA1', funciones, AHORA).map((f) => f.id), ['F01', 'F02']);
  const e = validarEstadoSala(salas[0], { estado: 'inhabilitada', motivo: '' }, funciones, AHORA);
  assert.deepEqual(e.map((x) => x.campo), ['motivo', 'estado']);
  assert.equal(e[1].mensaje, 'La sala tiene 2 funciones programadas. Reprogramalas o cancelalas antes de inhabilitarla.');
  assert.deepEqual(validarEstadoSala(salas[0], { estado: 'inhabilitada', motivo: 'Obra' }, funciones, '2031-01-01 00:00'), []);
  assert.deepEqual(validarEstadoSala(salas[0], { estado: 'habilitada', motivo: '' }, funciones, AHORA), []);
});
