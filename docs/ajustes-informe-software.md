# Ajustes entre el informe y el software — Teatro CaPaz S.A.

Punto y Hacha · TPI Sistemas y Procesos de Negocio · UTN FRVM. Estado del software: commit 2e95348 más esta documentación. Objetivo: qué cambiar para que el informe (TPI 1-3 con correcciones) represente el prototipo y viceversa.

## A. Cambios que deben hacerse en el INFORME

### A1. Objetivo del SI (corrección 2.1, TPI 3)
Reemplazar el objetivo por la fórmula de la cátedra, nombrando solo procesos: **"Brindar información sobre los procesos de Venta de Entradas, Programación de Funciones y Asociación de Socios para el nivel operativo, táctico y estratégico del Teatro CaPaz S.A., registrando las ventas presenciales y online, las funciones programadas y las altas y cuotas de los socios, y emitiendo los reportes de ventas, asistencia y ocupación, y estado de cuenta de socios para el control y la toma de decisiones de la Gerencia General y la Gerencia Administrativa."** Socio, sala, obra y función son datos, no procesos.

### A2. Límite
**Desde** que se registra la programación de una función, un cliente solicita entradas (boletería o web) o una persona solicita asociarse, **hasta** que se registra el cobro, se emiten las entradas o la constancia de asociación y se emiten los reportes. **Fuera**: plataforma externa de pagos (el SI solo recibe aprobado/rechazado), servicio de correo, marketing y difusión de la cartelera (quitar "difusión" del límite actual), mantenimiento de salas y sueldos.

### A3. Alcances generales (datos entre corchetes = campos reales de esquemas.js)
- **Gestionar Venta de Entradas**: Consultar funciones [obra | sala | fecha | hora | precio por sector]. Verificar disponibilidad [ubicación | sector | estado]. Verificar condición de socio [tipo y n° de documento; cuotas al día]. Calcular importe [subtotal | descuento | detalle del descuento | cargo por servicio | total]. Registrar cobro [tipo | origen | plataforma | medio | importe | estado | fecha | hora | referencia]. Registrar venta [n° | fecha | hora | canal | función | usuario | cliente: tipo y n° doc, nombre, correo | es socio | socio | cantidad | subtotal | descuento | cargo | total | estado | reintegro | vendedor | correo enviado]. Emitir entradas [código | función | ubicación | sector | precio | estado | reprogramada | función original | fecha de ingreso]. Registrar ingreso (control de ingreso). **Quitar** "Registrar la operación de venta" antes de derivar a la plataforma: online la venta se registra después del pago aprobado.
- **Gestionar Programación de Funciones**: Registrar función [obra | sala | fecha | hora | estado | imagen]. Registrar precios [función | sector | precio]. Verificar sala habilitada y que no haya choque de horario en la sala. Reprogramar función. Cancelar función [motivo]. Quitar "compatible con los requerimientos" y "calcular precios según promociones" (las promociones se aplican en la venta).
- **Gestionar Socios**: Verificar si la persona ya es socio [tipo y n° doc]. Registrar socio [n° de socio | tipo y n° doc | nombre | apellido | teléfono | correo | fecha de nacimiento | fecha de alta | estado | fecha y motivo de baja]. Registrar cuota [socio | período | vencimiento | importe | fecha y hora de pago | canal | n° de recibo | registrado por]. Calcular deuda; Registrar baja; Emitir recibo y constancia de asociación.
- **Gestionar Informes**: los cuatro de A5 (y los adicionales, opcionales).

### A4. Alcances de soporte (pantalla #/admin, solo administrador)
| Alcance | Datos [tabla] |
|---|---|
| Administrar Salas | [código, nombre, capacidad, características, estado, motivo de inhabilitación] |
| Administrar Obras de Teatro | [código, nombre, género, director, actores, país, año, duración, clasificación, sinopsis, imagen] |
| Administrar RR.HH. | [legajo, tipo y n° doc, nombre, apellido, cargo, correo, teléfono, fecha de ingreso, estado, domicilio] |
| Administrar Cargos / Géneros | [código, denominación o nombre, descripción] |
| Administrar Tipo Ubicación | [código, denominación, planta, descripción, numeración desde-hasta] |
| Administrar Promociones | [código, nombre, tipo, valor %, vigencia desde-hasta, condición, estado, descripción] |
| Administrar País / Provincia / Localidad | [código, nombre] / [+ país] / [+ provincia, código postal] |
| Administrar Ubicación | sin pantalla: se deriva de tipo de ubicación y sectores [tipo, nombre, filas, columnas] (ver C) |

Agregar como tablas nuevas del modelo: Usuarios (cuentas web y del personal: correo, contraseña, rol, datos personales), Pagos, Precios por función, Configuración y Feriados.

### A5. Informes (corrección 5.1), tal como están implementados
| Informe (verbo Emitir) | Periodicidad | Destinatario | Nivel |
|---|---|---|---|
| Emitir reporte de ventas de entradas por período: fecha, función, canal, entradas, descuento, subtotal e importe; compara boletería y online | Diario / semanal / mensual | Gerencia Administrativa | Táctico |
| Emitir reporte de asistencia y ocupación por función: capacidad, vendidas, ingresos validados, % de ocupación, asistencia y ausentes | Diario / semanal | Gerencia General | Estratégico |
| Emitir reporte mensual de estado de cuenta y cuotas de socios: n° de socio, estado, cuota del período, cuotas y monto adeudado, último pago | Mensual | Depto. de Socios y Gerencia Administrativa | Táctico |
| Emitir listado de pagos confirmados con tickets pendientes de envío | A demanda | Administración y Boletería | Operativo (control) |

Actualizar la tabla de salidas: agregar Constancia de asociación (socio, operativo) y Entradas PDF con QR; reemplazar "reporte diario de ventas por función y canal" y "demanda y ocupación" por los nombres de arriba.

### A6. BPMN (correcciones TPI 2)
- **Venta de entradas** (un proceso, caminos presencial y web): seleccionar función → cantidad → verificar disponibilidad → verificar condición de socio (con deuda: informar y vender **sin descuento**, sin cobrar la cuota) → calcular importe → cobrar → ¿cobro aprobado? (no: fin sin registrar) → re-verificar disponibilidad (online; si se perdió: fin "Venta no registrada") → registrar cobro, venta y entradas → emitir entradas (y enviarlas por correo online) → fin "Entradas emitidas". La web agrega ingreso, mayoría de edad y derivación a la plataforma externa.
- **Alta de socio**: solicitar documento → ¿ya es socio? (sí: fin "Persona ya registrada como socio"; dado de baja: reasociación con el mismo número) → solicitar y registrar datos → calcular e informar importe (primera cuota) → cobrar → ¿aprobado? (no: no se registra nada) → registrar cobro → generar n° de socio → alta definitiva → emitir constancia → fin "Nuevo socio registrado en el teatro". En el software los datos se guardan junto con el alta, después del cobro: aclararlo en el diagrama.
- El caso dice que el boletero decide el descuento; el SI lo decide con el estado de cuotas actualizado. Justificarlo como mejora al problema del caso.

### A7. Reglas agregadas fuera del enunciado (justificar u ocultar en la demo)
Cargo por servicio online del 10 % (costo de pasarela y envío; configurable en 0). Cancelación de entradas con reintegro: 100 % con 15 días o más, 50 % con 7 a 14, nada con menos; el cargo no se devuelve. Reprogramación de entradas: una vez, misma obra y precio, hasta 48 h antes.

### A8. Despliegue, anexos y video
- Mencionar el prototipo publicado en **Railway** (volumen persistente) con su URL: **https://teatro-capaz-production.up.railway.app/** y los usuarios de prueba del README.
- Anexo de capturas, cada una con su objetivo: inicio, cartelera, mapa de la función, resumen y pasarela (rechazo y aprobación), tickets PDF con QR, Mi cuenta (cancelar/reprogramar), boletería paso a paso, socio con deuda, alta de socio (cuatro pasos, "Persona ya registrada" y constancia), cobro de cuotas y recibo, control de ingreso, Administrar Salas y Obras, Programación de funciones y cada informe con su PDF.
- **Guion del video (10 min)**: 0:00 presentación de integrantes y objetivo del SI · 0:45 venta online con socio (rechazo y luego aprobación, tickets) · 2:45 venta presencial con DNI 28444555 (deuda, sin descuento) y control de ingreso · 4:30 Administrar Salas: inhabilitar la sala con motivo y ver que Programación no la ofrece · 6:00 los tres informes con su periodicidad y exportación a PDF · 9:15 cierre. Hablar sin leer.

## B. Cambios del SOFTWARE ya realizados por las correcciones
| Corrección docente / pedido | Cambio en el software | Commit |
|---|---|---|
| TPI 3, 5.1: tres informes con "Emitir" y periodicidad | Tres reportes nuevos + listado de pagos con tickets pendientes; los anteriores pasan a adicionales | 5058995 |
| TPI 2: no cobrar la cuota social dentro de la venta | Socio con deuda: se informa y se vende sin descuento | fc8a965 |
| TPI 2: cobro distinto de registro; no registrar sin cobro | Online: venta, entradas y pago se registran solo con pago aprobado | fc8a965 |
| TPI 2: secuencia "Registrar nuevo socio" | Documento primero, fin "Persona ya registrada", camino de rechazo, n° de socio, constancia PDF | fc8a965 |
| Pruebas de los dos puntos anteriores | Pruebas automáticas de venta y alta | 85fcaec |
| Enunciado, alcances de soporte | ABM de Salas, Obras, Géneros, Promociones, Tipos de ubicación, RR.HH., Cargos, País, Provincia, Localidad | 2e95348 |
| Proceso Programación de Funciones | Registrar, reprogramar y cancelar funciones con control de sala y horario | 2e95348 |
| Despliegue (pedido del equipo) | DATA_DIR, Railway/Render, /api/salud, sin registros fantasma si falla un guardado | f80a575 |
| TPI 3, 2.1: objetivo | README y PRODUCT con la fórmula; este documento | (este cambio) |

## C. Pendientes y limitaciones conocidas
- Cancelar una función no reintegra ni avisa automáticamente a los compradores: las entradas quedan registradas para gestionarlas una por una.
- Administrar Ubicación no tiene pantalla: las ubicaciones salen de tipos de ubicación y sectores.
- La asistencia efectiva depende de que se use el Control de ingreso; sin validaciones el informe muestra 0 ingresos.
- Si el pago se aprueba pero las ubicaciones se vendieron mientras tanto, la venta no se registra; la devolución del pago no se simula.
- El parámetro minutosReserva quedó sin uso: online ya no se reservan ubicaciones mientras se paga.
- Localidades no están vinculadas a socios ni empleados (el domicilio es texto).
- La interfaz no fue probada en un navegador por el agente: solo hay pruebas automáticas de reglas, informes, venta, alta, programación y servidor. Probar el recorrido completo antes de grabar.
- Pagos simulados, correo simulado sin Gmail y contraseñas en texto plano (prototipo académico). Sin volumen en Railway, los datos se pierden en cada despliegue.
