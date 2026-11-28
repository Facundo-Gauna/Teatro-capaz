// Cálculos de los informes de gestión (sin DOM ni estado global).
// Reciben los registros ya leídos de los archivos y devuelven los datos que la
// vista muestra y exporta a PDF. Se prueban con node:test (test/informes.test.mjs).

// ---------------------------------------------------------------------------
// Ventas cobradas
// Una venta cuenta en los informes solo si su cobro está confirmado:
// estado "confirmada" (o "pagada"/"aprobada" del flujo online nuevo), o bien un
// registro anterior "pendiente" que tiene un pago aprobado. Las canceladas,
// rechazadas, vencidas o anuladas nunca cuentan.
// ---------------------------------------------------------------------------

const ESTADOS_COBRADA = new Set(['confirmada', 'pagada', 'aprobada']);
const ESTADOS_ANULADA = new Set(['cancelada', 'rechazada', 'vencida', 'anulada']);
const ENTRADA_VENDIDA = new Set(['valida', 'usada']);

/** Último pago aprobado de cada venta (Map ventaId → pago) */
export function pagosAprobadosPorVenta(pagos = []) {
  const mapa = new Map();
  for (const p of pagos) {
    if (p.tipo !== 'venta' || p.estado !== 'aprobado') continue;
    const prev = mapa.get(p.origenId);
    if (!prev || `${p.fecha} ${p.hora}` >= `${prev.fecha} ${prev.hora}`) mapa.set(p.origenId, p);
  }
  return mapa;
}

export function ventaCobrada(venta, pagosOk) {
  if (!venta || ESTADOS_ANULADA.has(venta.estado)) return false;
  if (ESTADOS_COBRADA.has(venta.estado)) return true;
  return !!pagosOk?.has(venta.id);
}

export function ventasCobradas(ventas = [], pagos = []) {
  const ok = pagosAprobadosPorVenta(pagos);
  return ventas.filter((v) => ventaCobrada(v, ok));
}

export function entradaVendida(e) {
  return ENTRADA_VENDIDA.has(e.estado);
}

export function entradaIngresada(e) {
  return entradaVendida(e) && (e.estado === 'usada' || !!e.fechaIngreso);
}

export function emailEnviado(v) {
  return v.emailEnviado === true || v.emailEnviado === 1 || v.emailEnviado === '1';
}

/** socio | promocion | ninguno */
export function tipoDescuento(v) {
  if (v.esSocio === true || v.esSocio === 1 || v.esSocio === '1') return 'socio';
  return Number(v.descuento) > 0 ? 'promocion' : 'ninguno';
}

// ---------------------------------------------------------------------------
// Períodos (fechas ISO aaaa-mm-dd, cálculo en UTC para no depender del huso)
// ---------------------------------------------------------------------------

const p2 = (n) => String(n).padStart(2, '0');
const aUtc = (iso) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d || 1));
};
const aIso = (d) => `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;

export function sumarDiasIso(iso, n) {
  const d = aUtc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return aIso(d);
}

/** Lunes de la semana (lunes a domingo) que contiene la fecha */
export function inicioSemana(iso) {
  const dia = aUtc(iso).getUTCDay(); // 0 domingo
  return sumarDiasIso(iso, dia === 0 ? -6 : 1 - dia);
}

export function finDeMes(periodo) {
  const [a, m] = periodo.split('-').map(Number);
  return aIso(new Date(Date.UTC(a, m, 0)));
}

/** Clave del período que contiene la fecha: aaaa-mm-dd (diario y semanal) o aaaa-mm (mensual) */
export function clavePeriodo(periodicidad, iso) {
  if (periodicidad === 'semanal') return inicioSemana(iso);
  if (periodicidad === 'mensual') return iso.slice(0, 7);
  return iso.slice(0, 10);
}

export function rangoPeriodo(periodicidad, clave) {
  if (periodicidad === 'semanal') return { desde: clave, hasta: sumarDiasIso(clave, 6) };
  if (periodicidad === 'mensual') return { desde: `${clave}-01`, hasta: finDeMes(clave) };
  return { desde: clave, hasta: clave };
}

/** Claves distintas de período para un conjunto de fechas, de la más reciente a la más antigua */
export function periodosConDatos(periodicidad, fechas) {
  const set = new Set();
  for (const f of fechas) if (f) set.add(clavePeriodo(periodicidad, f));
  return [...set].sort().reverse();
}

/** Meses aaaa-mm desde → hasta, inclusive */
export function listaMeses(desde, hasta) {
  const lista = [];
  let [a, m] = desde.split('-').map(Number);
  const [ah, mh] = hasta.split('-').map(Number);
  while (a < ah || (a === ah && m <= mh)) {
    lista.push(`${a}-${p2(m)}`);
    if (++m > 12) {
      m = 1;
      a++;
    }
  }
  return lista;
}

// ---------------------------------------------------------------------------
// 1. Emitir reporte de ventas de entradas por período
// ---------------------------------------------------------------------------

const acumulado = () => ({ ventas: 0, entradas: 0, subtotal: 0, descuento: 0, cargo: 0, total: 0 });
function sumar(acc, v, entradas) {
  acc.ventas++;
  acc.entradas += entradas;
  acc.subtotal += Number(v.subtotal) || 0;
  acc.descuento += Number(v.descuento) || 0;
  acc.cargo += Number(v.cargoServicio) || 0;
  acc.total += Number(v.total) || 0;
}

/**
 * Agrupa las ventas cobradas del rango por fecha, función, canal y tipo de descuento.
 * entradasDe(venta) es opcional: si no se pasa se usa venta.cantidad.
 */
export function reporteVentas({ ventas = [], pagos = [], desde, hasta, entradasDe }) {
  const cantidad = (v) => (entradasDe ? entradasDe(v) : Number(v.cantidad) || 0);
  const lista = ventasCobradas(ventas, pagos).filter((v) => (!desde || v.fecha >= desde) && (!hasta || v.fecha <= hasta));
  const grupos = new Map();
  const porCanal = { presencial: acumulado(), online: acumulado() };
  const porDescuento = { socio: acumulado(), promocion: acumulado(), ninguno: acumulado() };
  const total = acumulado();
  for (const v of lista) {
    const td = tipoDescuento(v);
    const canal = v.canal === 'online' ? 'online' : 'presencial';
    const n = cantidad(v);
    const clave = [v.fecha, v.funcionId, canal, td, td === 'promocion' ? v.detalleDescuento || '' : ''].join('|');
    if (!grupos.has(clave))
      grupos.set(clave, { fecha: v.fecha, funcionId: v.funcionId, canal, tipoDescuento: td, detalleDescuento: td === 'ninguno' ? '' : v.detalleDescuento || '', ...acumulado() });
    sumar(grupos.get(clave), v, n);
    sumar(porCanal[canal], v, n);
    sumar(porDescuento[td], v, n);
    sumar(total, v, n);
  }
  const filas = [...grupos.values()].sort(
    (a, b) => a.fecha.localeCompare(b.fecha) || String(a.funcionId).localeCompare(String(b.funcionId)) || a.canal.localeCompare(b.canal) || a.tipoDescuento.localeCompare(b.tipoDescuento)
  );
  return { filas, porCanal, porDescuento, total };
}

// ---------------------------------------------------------------------------
// 2. Emitir reporte de asistencia y ocupación por función
// ---------------------------------------------------------------------------

/**
 * Capacidad habilitada de una función: ubicaciones vendibles de la sala.
 * Si la sala declara una capacidad menor que las ubicaciones generadas, manda la sala.
 */
export function capacidadHabilitada(sala, ubicacionesGeneradas) {
  const cap = Number(sala?.capacidad) || 0;
  const gen = Number(ubicacionesGeneradas) || 0;
  if (cap > 0 && gen > 0) return Math.min(cap, gen);
  return cap || gen;
}

/**
 * Vendidas = entradas válidas o usadas; ingresos efectivos = entradas con ingreso validado.
 * Los ausentes solo se calculan para funciones ya realizadas. Las funciones canceladas no se informan.
 */
export function reporteAsistencia({ funciones = [], entradas = [], desde, hasta, hoy, capacidadDe }) {
  const porFuncion = new Map();
  for (const e of entradas) {
    if (!entradaVendida(e)) continue;
    const r = porFuncion.get(e.funcionId) || { vendidas: 0, ingresos: 0 };
    r.vendidas++;
    if (entradaIngresada(e)) r.ingresos++;
    porFuncion.set(e.funcionId, r);
  }
  const filas = funciones
    .filter((f) => f.estado !== 'cancelada' && (!desde || f.fecha >= desde) && (!hasta || f.fecha <= hasta))
    .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`))
    .map((f) => {
      const { vendidas, ingresos } = porFuncion.get(f.id) || { vendidas: 0, ingresos: 0 };
      const capacidad = capacidadDe(f);
      const realizada = f.estado === 'finalizada' || (!!hoy && f.fecha < hoy);
      return {
        funcion: f, capacidad, vendidas, ingresos, realizada,
        ocupacion: capacidad ? vendidas / capacidad : 0,
        asistencia: realizada && vendidas ? ingresos / vendidas : null,
        ausentes: realizada ? vendidas - ingresos : null,
      };
    });
  const tot = { funciones: filas.length, realizadas: 0, capacidad: 0, vendidas: 0, ingresos: 0, ausentes: 0, vendidasRealizadas: 0 };
  for (const r of filas) {
    tot.capacidad += r.capacidad;
    tot.vendidas += r.vendidas;
    tot.ingresos += r.ingresos;
    if (r.realizada) {
      tot.realizadas++;
      tot.ausentes += r.ausentes;
      tot.vendidasRealizadas += r.vendidas;
    }
  }
  tot.ocupacion = tot.capacidad ? tot.vendidas / tot.capacidad : 0;
  tot.asistencia = tot.vendidasRealizadas ? (tot.vendidasRealizadas - tot.ausentes) / tot.vendidasRealizadas : null;
  return { filas, totales: tot };
}

// ---------------------------------------------------------------------------
// 3. Emitir reporte mensual de estado de cuenta y cuotas de socios
// Mismas reglas que estadoSocio() de reglas.js, pero a la fecha de corte del mes
// (fin de mes, o hoy si el mes está en curso) y contando solo los pagos hechos
// hasta ese día, para que un mes pasado no cambie con pagos posteriores.
// ---------------------------------------------------------------------------

export function fechaCorte(periodo, hoy) {
  const fin = finDeMes(periodo);
  return hoy && hoy < fin ? hoy : fin;
}

export function reporteCuotasSocios({ socios = [], cuotas = [], periodo, hoy, cuotaMensual, vencimientoDe }) {
  const inicio = `${periodo}-01`;
  const corte = fechaCorte(periodo, hoy);
  const cuotasPorSocio = new Map();
  for (const c of cuotas) {
    if (c.fechaPago && c.fechaPago > corte) continue;
    if (!cuotasPorSocio.has(c.socioId)) cuotasPorSocio.set(c.socioId, []);
    cuotasPorSocio.get(c.socioId).push(c);
  }
  const filas = [];
  for (const s of socios) {
    if (!s.fechaAlta || s.fechaAlta > corte) continue;
    const esBaja = s.estado === 'baja' && !!s.fechaBaja && s.fechaBaja <= corte;
    if (esBaja && s.fechaBaja < inicio) continue; // ya no era socio en el mes
    const propias = (cuotasPorSocio.get(s.id) || []).slice().sort((a, b) => a.periodo.localeCompare(b.periodo));
    const pagadas = new Map(propias.map((c) => [c.periodo, c]));
    const hasta = esBaja ? s.fechaBaja.slice(0, 7) : periodo;
    const pendientes = listaMeses(s.fechaAlta.slice(0, 7), hasta).filter((p) => !pagadas.has(p));
    const vencidas = esBaja ? [] : pendientes.filter((p) => vencimientoDe(p) < corte);
    const estado = esBaja ? 'baja' : vencidas.length ? 'deuda' : 'aldia';
    const cuotaMes = pagadas.get(periodo);
    let cuota;
    if (cuotaMes) cuota = { estado: 'pagada', fechaPago: cuotaMes.fechaPago, importe: Number(cuotaMes.importe) || 0 };
    else if (esBaja) cuota = { estado: 'baja' };
    else cuota = { estado: vencimientoDe(periodo) < corte ? 'vencida' : 'pendiente', vencimiento: vencimientoDe(periodo) };
    const ultimo = propias.reduce((m, c) => (c.fechaPago && c.fechaPago > m ? c.fechaPago : m), '');
    filas.push({ socio: s, estado, cuota, adeudadas: vencidas.length, montoAdeudado: vencidas.length * cuotaMensual, ultimoPago: ultimo || null });
  }
  filas.sort((a, b) => (Number(a.socio.nroSocio) || 0) - (Number(b.socio.nroSocio) || 0));
  const tot = { socios: filas.length, aldia: 0, deuda: 0, baja: 0, cuotasPagadas: 0, importeCuotasPeriodo: 0, cuotasAdeudadas: 0, montoAdeudado: 0, recaudadoEnMes: 0 };
  for (const r of filas) {
    tot[r.estado]++;
    if (r.cuota.estado === 'pagada') {
      tot.cuotasPagadas++;
      tot.importeCuotasPeriodo += r.cuota.importe;
    }
    tot.cuotasAdeudadas += r.adeudadas;
    tot.montoAdeudado += r.montoAdeudado;
  }
  for (const c of cuotas) if (c.fechaPago && c.fechaPago >= inicio && c.fechaPago <= corte) tot.recaudadoEnMes += Number(c.importe) || 0;
  tot.corte = corte;
  return { filas, totales: tot };
}

// ---------------------------------------------------------------------------
// 4. Emitir listado de pagos confirmados con tickets pendientes de envío
// Ventas online con el cobro aprobado cuyos tickets todavía no se enviaron por correo.
// ---------------------------------------------------------------------------

export function pagosConTicketsPendientes({ ventas = [], pagos = [] }) {
  const ok = pagosAprobadosPorVenta(pagos);
  const online = ventas.filter((v) => v.canal === 'online' && ventaCobrada(v, ok));
  const filas = online
    .filter((v) => !emailEnviado(v))
    .map((v) => {
      const pago = ok.get(v.id) || null;
      return { venta: v, pago, fecha: pago ? pago.fecha : v.fecha, hora: pago ? pago.hora : v.hora };
    })
    .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));
  return {
    filas,
    totales: {
      pendientes: filas.length,
      enviados: online.length - filas.length,
      entradas: filas.reduce((s, r) => s + (Number(r.venta.cantidad) || 0), 0),
      importe: filas.reduce((s, r) => s + (Number(r.venta.total) || 0), 0),
    },
  };
}
