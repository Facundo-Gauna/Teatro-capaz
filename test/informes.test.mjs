import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ventaCobrada, pagosAprobadosPorVenta, ventasCobradas, tipoDescuento, inicioSemana, clavePeriodo, rangoPeriodo, periodosConDatos,
  reporteVentas, capacidadHabilitada, reporteAsistencia, reporteCuotasSocios, fechaCorte, pagosConTicketsPendientes,
} from '../public/js/informes-calculos.js';
import { db, idx } from '../public/js/estado.js';
import { estadoSocio, vencimiento } from '../public/js/reglas.js';

const venta = (o) => ({
  id: 'V1', fecha: '2026-10-05', hora: '10:00', canal: 'presencial', funcionId: 'F01', esSocio: false, cantidad: 2,
  subtotal: 1000, descuento: 0, detalleDescuento: '', cargoServicio: 0, total: 1000, estado: 'confirmada', emailEnviado: false, ...o,
});
const pago = (o) => ({ id: 'P1', tipo: 'venta', origenId: 'V1', estado: 'aprobado', fecha: '2026-10-05', hora: '10:00', importe: 0, referencia: 'PS-1', ...o });

test('ventaCobrada: confirmada/pagada cuentan; pendiente solo con pago aprobado; anuladas nunca', () => {
  const ok = pagosAprobadosPorVenta([pago({ origenId: 'V2' }), pago({ origenId: 'V3', estado: 'rechazado' }), pago({ origenId: 'V4' })]);
  assert.equal(ventaCobrada(venta({ id: 'V1' }), ok), true);
  assert.equal(ventaCobrada(venta({ id: 'V9', estado: 'pagada' }), ok), true);
  assert.equal(ventaCobrada(venta({ id: 'V2', estado: 'pendiente' }), ok), true);
  assert.equal(ventaCobrada(venta({ id: 'V3', estado: 'pendiente' }), ok), false);
  assert.equal(ventaCobrada(venta({ id: 'V5', estado: 'pendiente' }), ok), false);
  assert.equal(ventaCobrada(venta({ id: 'V4', estado: 'cancelada' }), ok), false);
  assert.equal(ventaCobrada(venta({ id: 'V4', estado: 'rechazada' }), ok), false);
});

test('tipoDescuento distingue socio, promoción y sin descuento', () => {
  assert.equal(tipoDescuento(venta({ esSocio: true, descuento: 300 })), 'socio');
  assert.equal(tipoDescuento(venta({ descuento: 200 })), 'promocion');
  assert.equal(tipoDescuento(venta({})), 'ninguno');
});

test('períodos diario, semanal (lunes a domingo) y mensual', () => {
  assert.equal(inicioSemana('2026-10-07'), '2026-10-05'); // miércoles → lunes
  assert.equal(inicioSemana('2026-10-11'), '2026-10-05'); // domingo → lunes anterior
  assert.equal(inicioSemana('2026-10-05'), '2026-10-05');
  assert.equal(inicioSemana('2026-01-01'), '2025-12-29'); // cruza el año
  assert.equal(clavePeriodo('diario', '2026-10-07'), '2026-10-07');
  assert.equal(clavePeriodo('mensual', '2026-10-07'), '2026-10');
  assert.deepEqual(rangoPeriodo('semanal', '2026-10-05'), { desde: '2026-10-05', hasta: '2026-10-11' });
  assert.deepEqual(rangoPeriodo('mensual', '2026-02'), { desde: '2026-02-01', hasta: '2026-02-28' });
  assert.deepEqual(rangoPeriodo('diario', '2026-10-07'), { desde: '2026-10-07', hasta: '2026-10-07' });
  assert.deepEqual(periodosConDatos('mensual', ['2026-09-30', '2026-10-01', '2026-10-20', '']), ['2026-10', '2026-09']);
});

test('reporteVentas agrupa por fecha/función/canal/descuento y compara boletería vs online', () => {
  const ventas = [
    venta({ id: 'V1', canal: 'presencial', cantidad: 2, subtotal: 1000, total: 1000 }),
    venta({ id: 'V2', canal: 'presencial', cantidad: 1, subtotal: 500, total: 500 }),
    venta({ id: 'V3', canal: 'online', esSocio: true, cantidad: 3, subtotal: 1500, descuento: 450, detalleDescuento: 'Socio al día 30 %', cargoServicio: 150, total: 1200 }),
    venta({ id: 'V4', canal: 'online', cantidad: 1, subtotal: 500, descuento: 100, detalleDescuento: 'Martes 20 %', cargoServicio: 50, total: 450, estado: 'pendiente' }),
    venta({ id: 'V5', canal: 'online', cantidad: 1, subtotal: 500, total: 550, estado: 'pendiente' }), // sin pago aprobado
    venta({ id: 'V6', canal: 'presencial', estado: 'cancelada' }),
    venta({ id: 'V7', fecha: '2026-11-01' }), // fuera del rango
  ];
  const r = reporteVentas({ ventas, pagos: [pago({ origenId: 'V4' })], desde: '2026-10-01', hasta: '2026-10-31' });
  assert.equal(r.filas.length, 3);
  const boleteria = r.filas.find((f) => f.canal === 'presencial');
  assert.deepEqual([boleteria.ventas, boleteria.entradas, boleteria.total], [2, 3, 1500]);
  assert.deepEqual(r.porCanal.presencial, { ventas: 2, entradas: 3, subtotal: 1500, descuento: 0, cargo: 0, total: 1500 });
  assert.deepEqual(r.porCanal.online, { ventas: 2, entradas: 4, subtotal: 2000, descuento: 550, cargo: 200, total: 1650 });
  assert.equal(r.porDescuento.socio.descuento, 450);
  assert.equal(r.porDescuento.promocion.descuento, 100);
  assert.equal(r.total.total, 3150);
  assert.equal(r.filas.find((f) => f.tipoDescuento === 'promocion').detalleDescuento, 'Martes 20 %');
});

test('capacidadHabilitada usa la menor entre sala y ubicaciones generadas', () => {
  assert.equal(capacidadHabilitada({ capacidad: 600 }, 600), 600);
  assert.equal(capacidadHabilitada({ capacidad: 300 }, 600), 300);
  assert.equal(capacidadHabilitada(undefined, 600), 600);
  assert.equal(capacidadHabilitada({ capacidad: 450 }, 0), 450);
});

test('reporteAsistencia distingue vendidas de ingresos efectivos y calcula ausentes solo en funciones realizadas', () => {
  const funciones = [
    { id: 'F1', fecha: '2026-10-05', hora: '21:00', estado: 'finalizada' },
    { id: 'F2', fecha: '2026-10-08', hora: '20:00', estado: 'programada' },
    { id: 'F3', fecha: '2026-10-07', hora: '20:00', estado: 'cancelada' },
    { id: 'F4', fecha: '2026-10-20', hora: '20:00', estado: 'programada' },
  ];
  const e = (funcionId, estado, fechaIngreso = '') => ({ funcionId, estado, fechaIngreso });
  const entradas = [
    e('F1', 'usada', '2026-10-05 20:40'), e('F1', 'usada', '2026-10-05 20:50'), e('F1', 'valida'), e('F1', 'cancelada'), e('F1', 'anulada'),
    e('F2', 'valida'), e('F2', 'reservada'),
  ];
  const r = reporteAsistencia({ funciones, entradas, desde: '2026-10-05', hasta: '2026-10-11', hoy: '2026-10-07', capacidadDe: () => 10 });
  assert.deepEqual(r.filas.map((f) => f.funcion.id), ['F1', 'F2']);
  const [f1, f2] = r.filas;
  assert.deepEqual([f1.capacidad, f1.vendidas, f1.ingresos, f1.ausentes, f1.realizada], [10, 3, 2, 1, true]);
  assert.equal(f1.ocupacion, 0.3);
  assert.equal(f1.asistencia, 2 / 3);
  assert.deepEqual([f2.vendidas, f2.ingresos, f2.ausentes, f2.asistencia, f2.realizada], [1, 0, null, null, false]);
  assert.deepEqual(
    { capacidad: r.totales.capacidad, vendidas: r.totales.vendidas, ingresos: r.totales.ingresos, ausentes: r.totales.ausentes, realizadas: r.totales.realizadas },
    { capacidad: 20, vendidas: 4, ingresos: 2, ausentes: 1, realizadas: 1 }
  );
  assert.equal(r.totales.ocupacion, 0.2);
  assert.equal(r.totales.asistencia, 2 / 3);
});

const venc = (p) => `${p}-10`;
const cuota = (socioId, periodo, fechaPago, importe = 100) => ({ socioId, periodo, fechaPago, importe });

test('reporteCuotasSocios: estado de cuenta del mes con pagos hasta la fecha de corte', () => {
  const socios = [
    { id: 'S1', nroSocio: 1001, nombre: 'Ana', apellido: 'Paz', fechaAlta: '2026-08-02', estado: 'activo' },
    { id: 'S2', nroSocio: 1002, nombre: 'Beto', apellido: 'Sol', fechaAlta: '2026-08-15', estado: 'activo' },
    { id: 'S3', nroSocio: 1003, nombre: 'Ceci', apellido: 'Luz', fechaAlta: '2026-07-01', estado: 'baja', fechaBaja: '2026-10-03' },
    { id: 'S4', nroSocio: 1004, nombre: 'Dani', apellido: 'Mar', fechaAlta: '2026-07-01', estado: 'baja', fechaBaja: '2026-09-20' },
    { id: 'S5', nroSocio: 1005, nombre: 'Eva', apellido: 'Rio', fechaAlta: '2026-11-01', estado: 'activo' },
  ];
  const cuotas = [
    cuota('S1', '2026-08', '2026-08-02'), cuota('S1', '2026-09', '2026-09-05'), cuota('S1', '2026-10', '2026-10-08'),
    cuota('S2', '2026-08', '2026-08-15'), cuota('S2', '2026-09', '2026-11-02'), // pagó setiembre después del corte
    cuota('S3', '2026-07', '2026-07-01'),
  ];
  const r = reporteCuotasSocios({ socios, cuotas, periodo: '2026-10', hoy: '2026-11-28', cuotaMensual: 120, vencimientoDe: venc });
  assert.equal(r.totales.corte, '2026-10-31');
  assert.deepEqual(r.filas.map((f) => f.socio.id), ['S1', 'S2', 'S3']); // S4 ya era baja y S5 aún no era socio
  const [s1, s2, s3] = r.filas;
  assert.deepEqual([s1.estado, s1.cuota.estado, s1.adeudadas, s1.montoAdeudado, s1.ultimoPago], ['aldia', 'pagada', 0, 0, '2026-10-08']);
  assert.deepEqual([s2.estado, s2.cuota.estado, s2.adeudadas, s2.montoAdeudado, s2.ultimoPago], ['deuda', 'vencida', 2, 240, '2026-08-15']);
  assert.deepEqual([s3.estado, s3.cuota.estado, s3.adeudadas], ['baja', 'baja', 0]);
  assert.deepEqual(
    [r.totales.socios, r.totales.aldia, r.totales.deuda, r.totales.baja, r.totales.cuotasPagadas, r.totales.cuotasAdeudadas, r.totales.montoAdeudado, r.totales.recaudadoEnMes],
    [3, 1, 1, 1, 1, 2, 240, 100]
  );
});

test('reporteCuotasSocios: mes en curso corta en hoy y la cuota aún no vencida queda pendiente', () => {
  const socios = [{ id: 'S1', nroSocio: 1, fechaAlta: '2026-11-01', estado: 'activo' }];
  assert.equal(fechaCorte('2026-11', '2026-11-05'), '2026-11-05');
  const r = reporteCuotasSocios({ socios, cuotas: [], periodo: '2026-11', hoy: '2026-11-05', cuotaMensual: 120, vencimientoDe: venc });
  assert.deepEqual([r.filas[0].estado, r.filas[0].cuota.estado, r.filas[0].adeudadas], ['aldia', 'pendiente', 0]);
});

test('reporteCuotasSocios coincide con estadoSocio de reglas.js en el mes en curso', () => {
  // estadoSocio lee las cuotas del índice global y la configuración (vencimiento día 10, sin feriados)
  db.feriados = [];
  idx.config = new Map([['cuotaMensual', '15000'], ['diaVencimientoCuota', '10']]);
  const hoy = '2026-11-28';
  const socios = [
    { id: 'S1', nroSocio: 1, fechaAlta: '2026-06-03', estado: 'activo' },
    { id: 'S2', nroSocio: 2, fechaAlta: '2026-09-01', estado: 'activo' },
  ];
  const cuotas = [cuota('S1', '2026-06', '2026-06-03'), cuota('S1', '2026-07', '2026-07-05'), cuota('S2', '2026-09', '2026-09-01'), cuota('S2', '2026-10', '2026-10-09'), cuota('S2', '2026-11', '2026-11-09')];
  idx.cuotasPorSocio = new Map(socios.map((s) => [s.id, cuotas.filter((c) => c.socioId === s.id)]));
  const r = reporteCuotasSocios({ socios, cuotas, periodo: '2026-11', hoy, cuotaMensual: 15000, vencimientoDe: vencimiento });
  for (const fila of r.filas) {
    const ref = estadoSocio(fila.socio, hoy);
    assert.equal(fila.estado, ref.estado);
    assert.equal(fila.adeudadas, ref.vencidas.length);
    assert.equal(fila.montoAdeudado, ref.deuda);
  }
});

test('pagosConTicketsPendientes lista ventas online cobradas sin correo enviado, la más antigua primero', () => {
  const ventas = [
    venta({ id: 'V1', canal: 'online', emailEnviado: false, cantidad: 2, total: 2200 }),
    venta({ id: 'V2', canal: 'online', emailEnviado: true }),
    venta({ id: 'V3', canal: 'online', estado: 'pendiente', emailEnviado: false }), // sin pago aprobado
    venta({ id: 'V4', canal: 'presencial', emailEnviado: false }),
    venta({ id: 'V5', canal: 'online', estado: 'pagada', emailEnviado: false, cantidad: 1, total: 1100, fecha: '2026-10-01', hora: '09:00' }),
    venta({ id: 'V6', canal: 'online', estado: 'cancelada', emailEnviado: false }),
  ];
  const r = pagosConTicketsPendientes({ ventas, pagos: [pago({ origenId: 'V1', referencia: 'PS-AAA' }), pago({ origenId: 'V6' })] });
  assert.deepEqual(r.filas.map((f) => f.venta.id), ['V5', 'V1']);
  assert.equal(r.filas[1].pago.referencia, 'PS-AAA');
  assert.equal(r.filas[0].pago, null);
  assert.deepEqual(r.totales, { pendientes: 2, enviados: 1, entradas: 3, importe: 3300 });
  assert.equal(ventasCobradas(ventas, []).length, 4);
});
