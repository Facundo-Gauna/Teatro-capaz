# PRODUCT — Teatro CaPaz S.A.

## Platform
web (escritorio y celular)

## Stack
HTML, CSS y JavaScript sin framework; servidor Node.js con módulos nativos; persistencia en archivos de texto (carpeta configurable con `DATA_DIR`; en Railway, un volumen persistente). Chart.js, jsPDF y qrcode-generator incluidos localmente.

## Users
- Público que compra entradas online (mayores de edad, registrados).
- Socios del teatro (cuota mensual, 30 % de descuento al día).
- Personal de boletería (venta presencial, control de ingreso, altas de socios y cuotas).
- Encargado / Gerencia (informes).
- Administrador (todos los paneles, más Administración de datos de soporte y Programación de funciones).

## Product Purpose
**Objetivo del SI**: Brindar información sobre los procesos de Venta de Entradas, Programación de Funciones y Asociación de Socios para el nivel operativo, táctico y estratégico del Teatro CaPaz S.A., registrando las ventas presenciales y online, las funciones programadas y las altas y cuotas de los socios, y emitiendo los reportes de ventas, asistencia y ocupación, y estado de cuenta de socios para el control y la toma de decisiones de la Gerencia General y la Gerencia Administrativa.

Los procesos son Venta de Entradas, Programación de Funciones y Asociación de Socios. Socios, salas, obras y funciones son datos que esos procesos registran o consultan, no procesos.

**Límite**: desde que se registra la programación de una función, un cliente solicita entradas (en boletería o en el sitio web) o una persona solicita asociarse, hasta que se registra el cobro, se emiten las entradas o la constancia de asociación y se emiten los reportes para la Gerencia. Quedan fuera del límite la plataforma externa de pagos (el sistema solo recibe su resultado), el servicio de correo, el marketing y la difusión de la cartelera, el mantenimiento de las salas (solo se registra si están habilitadas) y la liquidación de sueldos.

**Alcances generales**: Gestionar Venta de Entradas, Gestionar Programación de Funciones, Gestionar Socios (asociación, cuotas y bajas) y Gestionar Informes.

**Alcances de soporte**: Administrar Salas, Obras de Teatro, Géneros, Promociones, Tipos de Ubicación, RR.HH., Cargos, Países, Provincias y Localidades. Las ubicaciones se derivan de los tipos de ubicación y los sectores (sin pantalla propia).

## Operating Context
TPI académico (Sistemas y Procesos de Negocio, UTN FRVM). Se presenta en vivo el 3 de noviembre de 2026. El foco es mostrar los procesos y la información, no construir un producto comercial.

## Capabilities and Constraints
- Funciones programables desde la interfaz (`#/programacion`): sala habilitada, sin choque de horario, precio por sector; reprogramar y cancelar.
- Ventas y altas de socio se registran solo con el cobro confirmado; la cuota social no se cobra dentro de la venta.
- Pagos simulados mediante una plataforma externa ficticia (fuera del límite del sistema).
- Email real opcional (Gmail + nodemailer); simulado por defecto.
- Reglas agregadas fuera del enunciado, a justificar en el informe: cargo por servicio online del 10 %, cancelación de entradas con reintegro y reprogramación de entradas.
- Marketing y difusión de la cartelera quedan fuera del alcance.

## Brand Commitments
- Logo del teatro y logo de Punto y Hacha usados sin modificar.
- Pie con “Desarrollado por Punto y Hacha — Tenemos el truco para elevar tu empresa”.
- Español de Argentina, moneda en pesos.

## Evidence on Hand
No hay fotos de las obras; se muestran marcos “Imagen no encontrada” hasta que se agreguen. Todos los datos son ficticios.

## Product Principles
- El sistema decide con información actualizada (por ejemplo, el descuento de socio), no la persona.
- El usuario siempre sabe qué está pasando: cada operación informa su estado.
- Los mismos datos alimentan ambos canales y los informes en tiempo real.
