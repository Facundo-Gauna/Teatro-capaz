// Informes para la Gerencia (rol encargado o administrador).
// Cada informe se recalcula al instante cuando cambian los datos (ventas, cuotas, socios).
// Van los tres reportes pedidos por la cátedra (con periodicidad) y el listado de
// control de la Entrega 3.
// Para agregar un informe nuevo, sumar un objeto a la lista INFORMES con su función calcular().
// Los cálculos puros (sin pantalla) están en ../informes-calculos.js.
import { db, idx, alCambiar, config } from '../estado.js';
import { estadoSocio, hoyIso, sumarDias, isoFecha, ubicaciones, vencimiento } from '../reglas.js';
import { icono, esc, pesos, numero, porcentaje, fechaCorta, fechaMedia, periodoTexto, aviso, setCargando } from '../ui.js';
import { pdfInforme, descargar } from '../pdf.js';
import {
  ventasCobradas, rangoPeriodo, clavePeriodo, periodosConDatos, listaMeses,
  reporteVentas, reporteAsistencia, reporteCuotasSocios, capacidadHabilitada, pagosConTicketsPendientes,
} from '../informes-calculos.js';

const PALETA = ['#7a3d9e', '#d9ad55', '#3f9a83', '#c46a4a', '#5f7fbf', '#b0476e', '#8a8f9c'];

const PERIODICIDAD = { diario: 'Diario', semanal: 'Semanal', mensual: 'Mensual' };
const CANAL = { presencial: 'Boletería', online: 'Online' };
const DESCUENTO = { socio: 'Socio', promocion: 'Promoción', ninguno: 'Sin descuento' };

function textoPeriodo(periodicidad, clave) {
  if (!clave) return '—';
  if (periodicidad === 'mensual') return periodoTexto(clave);
  if (periodicidad === 'semanal') {
    const r = rangoPeriodo('semanal', clave);
    return `Semana del ${fechaCorta(r.desde)} al ${fechaCorta(r.hasta)}`;
  }
  return fechaMedia(clave);
}

/** Opciones de período: las que tienen datos, de la más reciente a la más antigua */
function opcionesPeriodo(periodicidad, fechas) {
  return periodosConDatos(periodicidad, fechas).map((clave) => ({ valor: clave, texto: textoPeriodo(periodicidad, clave) }));
}

/** Período por defecto: el más reciente que ya empezó (si no hay, el más próximo) */
function periodoPorDefecto(opciones) {
  const hoy = hoyIso();
  return (opciones.find((o) => o.valor <= hoy) || opciones[opciones.length - 1])?.valor || '';
}

function nombreFuncion(funcionId) {
  const fn = idx.funciones.get(funcionId);
  if (!fn) return funcionId || '—';
  return `${idx.obras.get(fn.obraId)?.nombre || fn.obraId} · ${fechaCorta(fn.fecha)} ${fn.hora}`;
}

function capacidadDe(fn) {
  return capacidadHabilitada(idx.salas.get(fn.salaId), ubicaciones().length);
}

const pct = (v, dec = 1) => (v === null || v === undefined ? '—' : porcentaje(v, dec));

export const INFORMES = [
  {
    id: 'ventas-periodo',
    grupo: 'catedra',
    titulo: 'Emitir reporte de ventas de entradas por período',
    corto: 'Ventas por período',
    icono: 'receipt',
    destinatario: 'Gerencia Administrativa',
    nivel: 'Táctico',
    finalidad: 'Controlar las ventas de entradas del período (fecha, función, cantidad, canal, descuentos e importes) y comparar la venta en boletería con la venta online.',
    filtro: 'periodo',
    periodicidades: ['diario', 'semanal', 'mensual'],
    etiquetaFiltro: 'Fecha de la venta',
    periodos: (periodicidad) => opcionesPeriodo(periodicidad, ventasCobradas(db.ventas, db.pagos).map((v) => v.fecha)),
    calcular(f) {
      const { desde, hasta } = rangoPeriodo(f.periodicidad, f.periodo);
      const r = f.periodo ? reporteVentas({ ventas: db.ventas, pagos: db.pagos, desde, hasta }) : reporteVentas({ ventas: [] });
      const { presencial: b, online: o } = r.porCanal;
      const tot = r.total.total;
      const filaTotal = (nombre, c) => ['', nombre, '', numero(c.entradas), `${numero(c.ventas)} ventas`, pesos(c.subtotal), pesos(c.descuento), pesos(c.total)];
      return {
        kpis: [
          { etiqueta: `Total del período · ${numero(r.total.entradas)} entradas`, valor: pesos(tot) },
          { etiqueta: `Boletería · ${numero(b.entradas)} entradas`, valor: pesos(b.total) },
          { etiqueta: `Online · ${numero(o.entradas)} entradas`, valor: pesos(o.total) },
          { etiqueta: `Descuentos (socio ${pesos(r.porDescuento.socio.descuento)} · promoción ${pesos(r.porDescuento.promocion.descuento)})`, valor: pesos(r.total.descuento) },
        ],
        torta: { titulo: 'Importe vendido por canal', etiquetas: ['Boletería (presencial)', 'Online'], valores: [b.total, o.total] },
        conclusion: tot
          ? `En ${esc(textoPeriodo(f.periodicidad, f.periodo).toLowerCase())} se vendieron <b>${numero(r.total.entradas)} entradas</b> por <b>${pesos(tot)}</b>. La boletería aporta el <b>${porcentaje(b.total / tot)}</b> (${numero(b.entradas)} entradas) y la venta online el <b>${porcentaje(o.total / tot)}</b> (${numero(o.entradas)} entradas).`
          : 'No hay ventas con cobro confirmado en el período elegido.',
        columnas: [
          { titulo: 'Fecha', ancho: 0.8 }, { titulo: 'Función', ancho: 2.1 }, { titulo: 'Canal', ancho: 0.8 }, { titulo: 'Entradas', der: true, ancho: 0.75 },
          { titulo: 'Descuento', ancho: 1.2 }, { titulo: 'Subtotal', der: true, ancho: 1 }, { titulo: 'Desc. $', der: true, ancho: 0.9 }, { titulo: 'Importe', der: true, ancho: 1 },
        ],
        filas: [
          ...r.filas.map((x) => [
            fechaCorta(x.fecha), nombreFuncion(x.funcionId), CANAL[x.canal], numero(x.entradas),
            x.tipoDescuento === 'promocion' && x.detalleDescuento ? `Promoción: ${x.detalleDescuento}` : DESCUENTO[x.tipoDescuento],
            pesos(x.subtotal), pesos(x.descuento), pesos(x.total),
          ]),
          ...(r.filas.length ? [filaTotal('Total boletería', b), filaTotal('Total online', o), filaTotal('Total del período', r.total)] : []),
        ],
        filasTotales: r.filas.length ? 3 : 0,
        nota: 'Solo se incluyen ventas con el cobro confirmado (las canceladas, rechazadas o reservas sin pago no cuentan). Importe = subtotal − descuento + cargo por servicio online.',
      };
    },
  },
  {
    id: 'asistencia',
    grupo: 'catedra',
    titulo: 'Emitir reporte de asistencia y ocupación por función',
    corto: 'Asistencia y ocupación',
    icono: 'scan-line',
    destinatario: 'Gerencia General',
    nivel: 'Estratégico',
    finalidad: 'Comparar, por función, las entradas vendidas con la asistencia efectiva (ingresos validados en la puerta) sobre la capacidad habilitada de la sala, para evaluar la programación.',
    filtro: 'periodo',
    periodicidades: ['diario', 'semanal'],
    etiquetaFiltro: 'Fecha de la función',
    periodos: (periodicidad) => opcionesPeriodo(periodicidad, db.funciones.filter((x) => x.estado !== 'cancelada').map((x) => x.fecha)),
    calcular(f) {
      const { desde, hasta } = rangoPeriodo(f.periodicidad, f.periodo);
      const r = reporteAsistencia({ funciones: f.periodo ? db.funciones : [], entradas: db.entradas, desde, hasta, hoy: hoyIso(), capacidadDe });
      const t = r.totales;
      return {
        kpis: [
          { etiqueta: 'Ocupación vendida', valor: porcentaje(t.ocupacion, 1) },
          { etiqueta: `Entradas vendidas de ${numero(t.capacidad)} ubicaciones`, valor: numero(t.vendidas) },
          { etiqueta: 'Asistencia efectiva (funciones realizadas)', valor: pct(t.asistencia) },
          { etiqueta: 'Ausentes (vendidas sin ingreso)', valor: t.realizadas ? numero(t.ausentes) : '—' },
        ],
        torta: { titulo: 'Ubicaciones de las funciones del período', etiquetas: ['Ingresaron', 'Vendidas sin ingreso', 'Sin vender'], valores: [t.ingresos, t.vendidas - t.ingresos, Math.max(0, t.capacidad - t.vendidas)] },
        conclusion: t.funciones
          ? `${t.funciones === 1 ? 'La función' : `Las ${t.funciones} funciones`} de ${esc(textoPeriodo(f.periodicidad, f.periodo).toLowerCase())} ${t.funciones === 1 ? 'vendió' : 'vendieron'} el <b>${porcentaje(t.ocupacion, 1)}</b> de su capacidad habilitada. ${t.realizadas ? `En ${t.realizadas === 1 ? 'la función ya realizada' : `las ${t.realizadas} ya realizadas`} ingresó el <b>${pct(t.asistencia)}</b> de quienes compraron (${numero(t.ausentes)} ausentes).` : 'Ninguna se realizó todavía: la asistencia efectiva se conocerá al validar los ingresos.'}`
          : 'No hay funciones en el período elegido.',
        columnas: [
          { titulo: 'Función', ancho: 2.2 }, { titulo: 'Sala', ancho: 0.7 }, { titulo: 'Capacidad', der: true, ancho: 0.8 }, { titulo: 'Vendidas', der: true, ancho: 0.8 },
          { titulo: 'Ingresos', der: true, ancho: 0.8 }, { titulo: 'Ocupación', der: true, ancho: 1.1, barra: true }, { titulo: 'Asistencia', der: true, ancho: 0.9 }, { titulo: 'Ausentes', der: true, ancho: 0.8 },
        ],
        filas: r.filas.map((x) => [
          nombreFuncion(x.funcion.id), idx.salas.get(x.funcion.salaId)?.nombre || x.funcion.salaId, numero(x.capacidad), numero(x.vendidas), numero(x.ingresos),
          porcentaje(x.ocupacion, 1), x.realizada ? pct(x.asistencia) : 'Por realizarse', x.realizada ? numero(x.ausentes) : '—',
        ]),
        barras: r.filas.map((x) => x.ocupacion),
        nota: 'Ocupación = entradas vendidas / capacidad habilitada de la sala. Asistencia = ingresos validados / entradas vendidas. Las funciones canceladas no se informan.',
      };
    },
  },
  {
    id: 'cuotas-socios',
    grupo: 'catedra',
    titulo: 'Emitir reporte mensual de estado de cuenta y cuotas de socios',
    corto: 'Cuotas de socios',
    icono: 'id-card',
    destinatario: 'Departamento de Socios y Gerencia Administrativa',
    nivel: 'Táctico',
    finalidad: 'Conocer, al cierre de cada mes, qué socios pagaron la cuota del período, quiénes adeudan cuotas vencidas y el monto total adeudado.',
    filtro: 'periodo',
    periodicidades: ['mensual'],
    etiquetaFiltro: 'Mes',
    periodos: () => {
      const altas = db.socios.map((s) => s.fechaAlta).filter(Boolean).sort();
      const hoy = hoyIso().slice(0, 7);
      if (!altas.length) return [];
      return listaMeses(altas[0].slice(0, 7), hoy).reverse().map((p) => ({ valor: p, texto: periodoTexto(p) }));
    },
    calcular(f) {
      const cuotaMensual = config('cuotaMensual', 12000);
      const r = f.periodo
        ? reporteCuotasSocios({ socios: db.socios, cuotas: db.cuotas, periodo: f.periodo, hoy: hoyIso(), cuotaMensual, vencimientoDe: vencimiento })
        : { filas: [], totales: { socios: 0, aldia: 0, deuda: 0, baja: 0, cuotasPagadas: 0, cuotasAdeudadas: 0, montoAdeudado: 0, recaudadoEnMes: 0 } };
      const t = r.totales;
      const ESTADO = { aldia: 'Al día', deuda: 'Con deuda', baja: 'Baja' };
      const cuotaTexto = (c) =>
        c.estado === 'pagada' ? `Pagada ${fechaCorta(c.fechaPago)}` : c.estado === 'vencida' ? 'Vencida impaga' : c.estado === 'baja' ? 'No corresponde (baja)' : `Pendiente (vence ${fechaCorta(c.vencimiento)})`;
      const mes = f.periodo ? periodoTexto(f.periodo) : '—';
      return {
        kpis: [
          { etiqueta: `Socios del mes · ${t.aldia} al día`, valor: numero(t.socios) },
          { etiqueta: 'Cuotas del período cobradas', valor: `${numero(t.cuotasPagadas)} de ${numero(t.socios - t.baja)}` },
          { etiqueta: `Monto adeudado · ${numero(t.cuotasAdeudadas)} cuotas`, valor: pesos(t.montoAdeudado) },
          { etiqueta: 'Cobrado por cuotas en el mes', valor: pesos(t.recaudadoEnMes) },
        ],
        torta: { titulo: `Estado de los socios · ${mes}`, etiquetas: ['Al día', 'Con deuda', 'Baja en el mes'], valores: [t.aldia, t.deuda, t.baja] },
        conclusion: t.socios
          ? `Al ${fechaCorta(t.corte)}, <b>${numero(t.aldia)}</b> de ${numero(t.socios)} socios están al día y <b>${numero(t.deuda)}</b> tienen cuotas vencidas por <b>${pesos(t.montoAdeudado)}</b>. Se ${t.cuotasPagadas === 1 ? 'cobró 1 cuota' : `cobraron ${numero(t.cuotasPagadas)} cuotas`} de ${esc(mes.toLowerCase())}.`
          : 'No hay socios en el mes elegido.',
        columnas: [
          { titulo: 'N° socio', ancho: 0.7 }, { titulo: 'Socio', ancho: 1.8 }, { titulo: 'Estado', ancho: 0.9 }, { titulo: 'Cuota del período', ancho: 1.6 },
          { titulo: 'Adeudadas', der: true, ancho: 0.8 }, { titulo: 'Monto adeudado', der: true, ancho: 1.1 }, { titulo: 'Último pago', ancho: 0.9 },
        ],
        filas: [
          ...r.filas.map((x) => [String(x.socio.nroSocio), `${x.socio.nombre} ${x.socio.apellido}`, ESTADO[x.estado], cuotaTexto(x.cuota), numero(x.adeudadas), pesos(x.montoAdeudado), x.ultimoPago ? fechaCorta(x.ultimoPago) : 'Sin pagos']),
          ...(r.filas.length ? [['', 'Totales', `${t.aldia} al día · ${t.deuda} con deuda`, `${t.cuotasPagadas} pagadas`, numero(t.cuotasAdeudadas), pesos(t.montoAdeudado), '']] : []),
        ],
        filasTotales: r.filas.length ? 1 : 0,
        nota: `Estado de cuenta a la fecha de corte (fin de mes, o hoy si el mes está en curso), contando solo los pagos registrados hasta ese día. Las cuotas vencidas se valorizan a la cuota vigente (${pesos(cuotaMensual)}).`,
      };
    },
  },
  {
    id: 'tickets-pendientes',
    grupo: 'catedra',
    titulo: 'Emitir listado de pagos confirmados con tickets pendientes de envío',
    corto: 'Tickets pendientes de envío',
    icono: 'mail',
    destinatario: 'Administración y Boletería',
    nivel: 'Operativo (control)',
    finalidad: 'Conciliar los pagos aprobados por la plataforma externa con el envío de tickets: lista las ventas online cobradas cuyos tickets todavía no se enviaron por correo.',
    filtro: 'ninguno',
    calcular() {
      const r = pagosConTicketsPendientes({ ventas: db.ventas, pagos: db.pagos });
      const t = r.totales;
      return {
        kpis: [
          { etiqueta: 'Ventas con tickets pendientes', valor: numero(t.pendientes) },
          { etiqueta: 'Entradas a enviar', valor: numero(t.entradas) },
          { etiqueta: 'Importe cobrado involucrado', valor: pesos(t.importe) },
          { etiqueta: 'Pago más antiguo sin envío', valor: r.filas[0] ? fechaCorta(r.filas[0].fecha) : '—' },
        ],
        torta: { titulo: 'Ventas online con pago confirmado', etiquetas: ['Tickets enviados', 'Pendientes de envío'], valores: [t.enviados, t.pendientes] },
        conclusion: t.pendientes
          ? `Hay <b>${numero(t.pendientes)}</b> ventas online cobradas con <b>${numero(t.entradas)} entradas</b> cuyos tickets no se enviaron. Reenviarlas desde la boletería o la cuenta del cliente.`
          : 'Todos los pagos online confirmados tienen sus tickets enviados: no hay diferencias para conciliar.',
        columnas: [
          { titulo: 'Venta', ancho: 0.6 }, { titulo: 'Pago', ancho: 1 }, { titulo: 'Cliente', ancho: 1.4 }, { titulo: 'Correo', ancho: 1.6 },
          { titulo: 'Función', ancho: 1.8 }, { titulo: 'Entradas', der: true, ancho: 0.7 }, { titulo: 'Importe', der: true, ancho: 0.9 }, { titulo: 'Referencia', ancho: 1 },
        ],
        filas: r.filas.map((x) => [
          `N° ${x.venta.nro}`, `${fechaCorta(x.fecha)} ${x.hora}`, x.venta.clienteNombre, x.venta.clienteEmail || '—', nombreFuncion(x.venta.funcionId),
          numero(Number(x.venta.cantidad) || 0), pesos(x.venta.total), x.pago?.referencia || '—',
        ]),
        nota: 'Incluye ventas online con pago aprobado (o confirmadas) y el correo con los tickets sin enviar. La venta más antigua aparece primero.',
      };
    },
  },
];

let raizActual = null;
let actualId = 'ventas-periodo';

const GRUPOS = [
  ['catedra', 'Reportes solicitados'],
];
const filtros = {};
let grafico = null;
let ultimaActualizacion = new Date();
let desuscribir = null;

function presets() {
  const hoy = new Date();
  return [
    ['todo', 'Todo', '', ''],
    ['30', 'Últimos 30 días', isoFecha(sumarDias(hoy, -30)), isoFecha(hoy)],
    ['mes', 'Este mes', isoFecha(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), isoFecha(hoy)],
    ['anio', `Año ${hoy.getFullYear()}`, `${hoy.getFullYear()}-01-01`, `${hoy.getFullYear()}-12-31`],
  ];
}

export function render(raiz, { params }) {
  raizActual = raiz;
  if (params[0] && INFORMES.some((i) => i.id === params[0])) actualId = params[0];
  ultimaActualizacion = new Date();
  pintar();
  desuscribir?.();
  // Las ventas o pagos hechos en esta misma pestaña también refrescan el informe
  desuscribir = alCambiar((ev) => {
    if (ev.propio) alActualizar();
  });
}

export function salir() {
  grafico?.destroy();
  grafico = null;
  desuscribir?.();
}

export function alActualizar() {
  if (!raizActual?.isConnected) return;
  ultimaActualizacion = new Date();
  pintar(true);
}

export function alCambiarTema() {
  pintar();
}

function kpisGenerales() {
  const confirmadas = ventasCobradas(db.ventas, db.pagos);
  const canceladas = db.ventas.filter((v) => v.estado === 'cancelada');
  const recaudacion = confirmadas.reduce((s, v) => s + v.total, 0) + canceladas.reduce((s, v) => s + v.total - v.reintegro, 0);
  const vendidas = db.entradas.filter((e) => e.estado === 'valida' || e.estado === 'usada').length;
  const cap = ubicaciones().length * db.funciones.length;
  const activos = db.socios.filter((s) => s.estado !== 'baja');
  const alDia = activos.filter((s) => estadoSocio(s).alDia).length;
  return `<div class="kpis">
    <div class="kpi"><small>Recaudación acumulada</small><b>${pesos(recaudacion)}</b><span>${numero(confirmadas.length)} ventas confirmadas</span></div>
    <div class="kpi"><small>Entradas vendidas</small><b>${numero(vendidas)}</b><span>en ${db.funciones.length} funciones</span></div>
    <div class="kpi"><small>Ocupación general</small><b>${porcentaje(vendidas / cap, 1)}</b><span>sobre ${numero(cap)} ubicaciones</span></div>
    <div class="kpi"><small>Socios activos</small><b>${activos.length}</b><span>${alDia} con cuotas al día</span></div>
  </div>`;
}

function pintar(desdeVivo = false) {
  const inf = INFORMES.find((i) => i.id === actualId);
  const f = (filtros[inf.id] ||= { preset: 'todo', desde: '', hasta: '', funcionId: '', periodicidad: inf.periodicidades?.[0] || '', periodo: '' });
  if (inf.filtro === 'periodo') {
    const ops = inf.periodos(f.periodicidad);
    if (!ops.some((o) => o.valor === f.periodo)) f.periodo = periodoPorDefecto(ops);
  }
  const r = inf.calcular(f);
  const hora = ultimaActualizacion.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  raizActual.innerHTML = `
  <div class="panel-app">
    <div class="panel-app__cab"><div><span class="texto-3">Gestionar informes</span><h1 class="titulo-pagina">Informes de gestión</h1></div>
      <span class="en-vivo ${desdeVivo ? 'flash' : ''}" role="status"><i></i> En vivo · actualizado ${hora}</span></div>
    ${kpisGenerales()}
    <div class="layout-lateral">
      <nav class="menu-lateral" role="tablist" aria-label="Informes disponibles">
        ${GRUPOS.map(([g, nombre]) => `<p class="pequeno texto-3" role="presentation" style="margin:${g === 'catedra' ? '0' : '12px'} 14px 2px;text-transform:uppercase;letter-spacing:.08em;font-weight:700">${nombre}</p>${INFORMES.filter((i) => i.grupo === g)
          .map((i) => `<button role="tab" type="button" aria-selected="${i.id === inf.id}" data-inf="${i.id}">${icono(i.icono)}<span>${i.corto}<small>${i.nivel} · ${i.destinatario.split(' y ')[0]}</small></span></button>`)
          .join('')}`).join('')}
      </nav>
      <article class="informe panel" aria-labelledby="t-inf">
        <div class="informe__cab">
          <div><h2 id="t-inf">${esc(inf.titulo)}</h2>
            <p class="texto-2" style="max-width:68ch;margin-top:6px">${esc(inf.finalidad)}</p>
            <div class="informe__meta"><span class="etiqueta etiqueta--oro">${inf.nivel}</span><span class="etiqueta">${esc(inf.destinatario)}</span></div></div>
          <button class="boton boton--oro" type="button" id="pdf">${icono('download')} Exportar PDF</button>
        </div>
        ${filtrosHtml(inf, f)}
        <div class="kpis" style="margin:0">${r.kpis.map((k) => `<div class="kpi"><small>${esc(k.etiqueta)}</small><b style="font-size:1.3rem">${esc(k.valor)}</b></div>`).join('')}</div>
        <p class="conclusion">${r.conclusion}</p>
        <div class="informe__cuerpo">
          <figure style="margin:0" class="pila-chica">
            <figcaption class="texto-2 pequeno" style="text-align:center">${esc(r.torta.titulo)}</figcaption>
            <div class="torta"><canvas id="torta" role="img" aria-label="${esc(r.torta.titulo)}: ${r.torta.etiquetas.map((e, i) => `${e} ${r.torta.valores[i]}`).join(', ')}"></canvas></div>
          </figure>
          <div class="tabla-envoltorio" style="max-height:420px">
            <table class="tabla"><thead><tr>${r.columnas.map((c) => `<th class="${c.der ? 'der' : ''}">${esc(c.titulo)}</th>`).join('')}</tr></thead>
            <tbody>${r.filas.length ? r.filas
              .map((fila, i) => `<tr class="${r.resaltar === i ? 'seleccionada' : ''}"${r.filasTotales && i >= r.filas.length - r.filasTotales ? ' style="font-weight:700"' : ''}>${fila
                .map((celda, j) => {
                  const col = r.columnas[j];
                  if (col.barra && r.barras?.[i] !== undefined) return `<td class="der"><div class="fila" style="gap:8px;justify-content:flex-end;flex-wrap:nowrap"><span>${esc(celda)}</span><div class="barra-mini" style="width:70px"><span style="width:${(r.barras[i] * 100).toFixed(1)}%"></span></div></div></td>`;
                  return `<td class="${col.der ? 'der' : ''}">${esc(celda)}</td>`;
                })
                .join('')}</tr>`)
              .join('') : `<tr><td colspan="${r.columnas.length}" class="texto-3">Sin datos para los filtros elegidos.</td></tr>`}</tbody></table>
          </div>
        </div>
        ${r.nota ? `<p class="pequeno texto-3">${esc(r.nota)}</p>` : ''}
      </article>
    </div>
  </div>`;

  raizActual.querySelectorAll('[data-inf]').forEach((b) =>
    b.addEventListener('click', () => {
      actualId = b.dataset.inf;
      history.replaceState(null, '', '#/informes/' + actualId);
      pintar();
    })
  );
  activarFiltros(inf, f);
  dibujarTorta(raizActual.querySelector('#torta'), r.torta, !desdeVivo);
  raizActual.querySelector('#pdf').addEventListener('click', (e) => exportar(e.currentTarget, inf, f, r));
}

function filtrosHtml(inf, f) {
  if (inf.filtro === 'ninguno') return `<p class="pequeno texto-3">Este informe usa todos los datos registrados; no admite filtros.</p>`;
  if (inf.filtro === 'periodo') {
    const ops = inf.periodos(f.periodicidad);
    return `<div class="filtros-informe">
    <div class="campo"><span class="etiqueta-campo pequeno texto-3">Periodicidad</span>
      <div class="segmentado">${inf.periodicidades.map((p) => `<button type="button" aria-pressed="${f.periodicidad === p}" data-periodicidad="${p}">${PERIODICIDAD[p]}</button>`).join('')}</div></div>
    <div class="campo" style="min-width:260px;flex:1"><label for="f-periodo">${esc(inf.etiquetaFiltro)}</label><select class="entrada" id="f-periodo">${
      ops.length ? ops.map((o) => `<option value="${o.valor}" ${o.valor === f.periodo ? 'selected' : ''}>${esc(o.texto)}</option>`).join('') : '<option value="">Sin datos registrados</option>'
    }</select></div>
  </div>`;
  }
  const funcSel =
    inf.filtro === 'funcion'
      ? `<div class="campo" style="min-width:260px;flex:1"><label for="f-func">Función a graficar</label><select class="entrada" id="f-func"><option value="">Todas las del rango</option>${db.funciones
          .slice()
          .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))
          .filter((x) => (!f.desde || x.fecha >= f.desde) && (!f.hasta || x.fecha <= f.hasta))
          .map((x) => `<option value="${x.id}" ${x.id === f.funcionId ? 'selected' : ''}>${fechaCorta(x.fecha)} ${x.hora} · ${esc(idx.obras.get(x.obraId).nombre)}</option>`)
          .join('')}</select></div>`
      : '';
  return `<div class="filtros-informe">
    <div class="campo"><span class="etiqueta-campo pequeno texto-3">${esc(inf.etiquetaFiltro)}</span>
      <div class="segmentado">${presets().map(([id, t]) => `<button type="button" aria-pressed="${f.preset === id}" data-preset="${id}">${t}</button>`).join('')}</div></div>
    <div class="campo"><label for="f-desde">Desde</label><input class="entrada" type="date" id="f-desde" value="${f.desde}"></div>
    <div class="campo"><label for="f-hasta">Hasta</label><input class="entrada" type="date" id="f-hasta" value="${f.hasta}"></div>
    ${funcSel}
  </div>`;
}

function activarFiltros(inf, f) {
  const r = raizActual;
  r.querySelectorAll('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => {
      const p = presets().find((x) => x[0] === b.dataset.preset);
      Object.assign(f, { preset: p[0], desde: p[2], hasta: p[3], funcionId: '' });
      pintar();
    })
  );
  r.querySelector('#f-desde')?.addEventListener('change', (e) => {
    Object.assign(f, { desde: e.target.value, preset: '' });
    pintar();
  });
  r.querySelector('#f-hasta')?.addEventListener('change', (e) => {
    Object.assign(f, { hasta: e.target.value, preset: '' });
    pintar();
  });
  r.querySelector('#f-func')?.addEventListener('change', (e) => {
    f.funcionId = e.target.value;
    pintar();
  });
  r.querySelectorAll('[data-periodicidad]').forEach((b) =>
    b.addEventListener('click', () => {
      const anterior = f.periodo ? rangoPeriodo(f.periodicidad, f.periodo).desde : '';
      f.periodicidad = b.dataset.periodicidad;
      // Se conserva la fecha elegida: el nuevo período es el que la contiene, si tiene datos
      f.periodo = anterior ? clavePeriodo(f.periodicidad, anterior) : '';
      pintar();
    })
  );
  r.querySelector('#f-periodo')?.addEventListener('change', (e) => {
    f.periodo = e.target.value;
    pintar();
  });
}

function colorTexto() {
  return getComputedStyle(document.documentElement).getPropertyValue('--texto').trim() || '#f4ecdd';
}

function configTorta(t, { animar, texto, fondoBorde, fuente = 13 }) {
  return {
    type: 'pie',
    data: {
      labels: t.etiquetas,
      datasets: [{ data: t.valores, backgroundColor: PALETA.slice(0, t.valores.length), borderColor: fondoBorde, borderWidth: 2, hoverOffset: 8 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      animation: animar && !matchMedia('(prefers-reduced-motion: reduce)').matches ? { duration: 700 } : false,
      plugins: {
        legend: { position: 'bottom', labels: { color: texto, font: { family: 'Manrope', size: fuente, weight: '600' }, padding: fuente + 1, usePointStyle: true } },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const tot = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const v = ctx.parsed;
              const fmt = v > 5000 ? pesos(v) : numero(v);
              return ` ${ctx.label}: ${fmt} (${porcentaje(tot ? v / tot : 0, 1)})`;
            },
          },
        },
      },
    },
    plugins: [
      {
        id: 'porcentajes',
        afterDatasetsDraw(chart) {
          const { ctx } = chart;
          const ds = chart.data.datasets[0];
          const tot = ds.data.reduce((a, b) => a + b, 0);
          chart.getDatasetMeta(0).data.forEach((arc, i) => {
            const v = ds.data[i];
            if (!tot || v / tot < 0.05) return;
            const p = arc.tooltipPosition();
            ctx.save();
            ctx.fillStyle = i === 1 ? '#1d1124' : '#ffffff';
            ctx.font = `700 ${fuente}px Manrope, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${Math.round((v / tot) * 100)} %`, p.x, p.y);
            ctx.restore();
          });
        },
      },
    ],
  };
}

function dibujarTorta(canvas, t, animar) {
  grafico?.destroy();
  if (!window.Chart) return;
  const fondo = getComputedStyle(document.documentElement).getPropertyValue('--superficie').trim();
  grafico = new window.Chart(canvas, configTorta(t, { animar, texto: colorTexto(), fondoBorde: fondo }));
}

async function exportar(btn, inf, f, r) {
  setCargando(btn, true, 'Generando PDF…');
  // Se dibuja una copia del gráfico con texto oscuro sobre blanco para el papel
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 600;
  c.style.cssText = 'position:fixed;left:-2000px;top:0;width:900px;height:600px';
  document.body.appendChild(c);
  const cfg = configTorta(r.torta, { animar: false, texto: '#22132b', fondoBorde: '#ffffff', fuente: 22 });
  const tmp = new window.Chart(c, { ...cfg, options: { ...cfg.options, responsive: false, devicePixelRatio: 2 } });
  const imagen = tmp.toBase64Image('image/png');
  tmp.destroy();
  c.remove();
  const textoFiltro =
    inf.filtro === 'ninguno'
      ? `Sin filtros (todos los datos al ${fechaCorta(hoyIso())})`
      : inf.filtro === 'periodo'
      ? `Periodicidad: ${PERIODICIDAD[f.periodicidad]} · ${inf.etiquetaFiltro}: ${textoPeriodo(f.periodicidad, f.periodo)}`
      : `${inf.etiquetaFiltro}: ${f.desde ? fechaCorta(f.desde) : 'inicio'} a ${f.hasta ? fechaCorta(f.hasta) : 'hoy'}${f.funcionId ? ` · Función ${fechaMedia(idx.funciones.get(f.funcionId).fecha)}` : ''}`;
  const doc = await pdfInforme({
    titulo: inf.titulo,
    finalidad: inf.finalidad,
    destinatario: `${inf.destinatario} (nivel ${inf.nivel.toLowerCase()})`,
    filtros: textoFiltro,
    kpis: r.kpis,
    imagen,
    columnas: r.columnas,
    filas: r.filas,
    conclusion: r.conclusion.replace(/<[^>]+>/g, ''),
  });
  descargar(doc, `informe-${inf.id}-${hoyIso()}.pdf`);
  setCargando(btn, false);
  aviso('Informe exportado', `${inf.titulo} (PDF)`, 'exito');
}
