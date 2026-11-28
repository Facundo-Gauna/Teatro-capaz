# Teatro CaPaz S.A. — Prototipo del Sistema de Información

TPI de **Sistemas y Procesos de Negocio** · Ingeniería en Sistemas de Información · UTN FRVM
Desarrollado por **Punto y Hacha** — *“Tenemos el truco para elevar tu empresa”*

Prototipo funcional que muestra cómo el Sistema de Información da soporte a los procesos del teatro: la **venta de entradas** (online y en boletería), la **programación de funciones** y la **asociación de socios** (con el cobro de cuotas), más la administración de los datos de soporte y los informes para la Gerencia. Los datos se guardan en **archivos de texto** (sin base de datos).

**Demo en línea**: [https://teatro-capaz-production.up.railway.app/](https://teatro-capaz-production.up.railway.app/) (Railway, con volumen persistente)

**Objetivo del SI**: brindar información sobre los procesos de Venta de Entradas, Programación de Funciones y Asociación de Socios para el nivel operativo, táctico y estratégico del Teatro CaPaz S.A.

---

## Cómo ejecutarlo

Requisito: **Node.js 18 o superior**. No hace falta instalar nada más.

```bash
node server.js
```

Abrí **http://localhost:3000** en el navegador. Para detenerlo: `Ctrl + C`.

Si los archivos de datos no existen, se generan solos al iniciar. Para volver a los datos de ejemplo: menú del usuario administrador → **Restablecer datos de ejemplo**, o `node scripts/generar-datos.js`.

Pruebas automáticas (reglas, informes, venta, alta de socio, programación y servidor): `npm test`.

### Usuarios de prueba

| Rol | Correo | Contraseña | Entra a |
|---|---|---|---|
| Administrador | admin@gmail.com | admin | Boletería, Informes, Administración, Programación y su cuenta |
| Boletero | boletero@gmail.com | boletero | Boletería |
| Encargado | encargado@gmail.com | encargado | Informes |
| Cliente socio al día | socio@gmail.com | 1234 | Compra online con 30 % |
| Cliente socio con deuda | deudor@gmail.com | 1234 | Ve su deuda, puede pagar o darse de baja |
| Cliente no socio | cliente@gmail.com | 1234 | Compra online, puede asociarse |

Los clientes generados tienen contraseña `1234`. También podés crear una cuenta nueva desde **Registrarse**.

### Envío real de correos (opcional)

Sin configurar nada, el PDF se descarga y el envío figura como **simulado**. Para que llegue de verdad:

1. Copiá `.env.example` como `.env` y completá tu Gmail y una *contraseña de aplicación* de Google.
2. Ejecutá `npm install` (instala `nodemailer`).
3. Reiniciá con `node server.js`. La consola indica “Email: envío real con Gmail”.

---

## Despliegue en Railway

El servidor escribe los archivos de datos en disco, así que necesita un hosting con **disco persistente**. Usamos **Railway** con un *Volume*.

1. Subí el repositorio a GitHub (rama `main`).
2. Entrá a **[railway.app](https://railway.app)** e iniciá sesión con GitHub.
3. **New Project** → **Deploy from GitHub repo** → elegí el repositorio y la rama **main**.
4. En el servicio creado: clic derecho (o **+ New**) → **Volume** → montalo en **`/data`**.
5. En **Variables** del servicio agregá:
   - `DATA_DIR` = `/data` (obligatoria: es donde se guardan los datos).
   - Opcional, para correos reales: `GMAIL_USER` y `GMAIL_APP_PASSWORD` (contraseña de aplicación de Google).
6. No hace falta configurar nada más: Railway lee `railway.json` (arranca con `node server.js` y controla la salud en `/api/salud`) e inyecta la variable `PORT`, que el servidor ya usa.
7. **Settings** → **Networking** → **Generate Domain**. Esa es la URL pública del prototipo; la actual es **https://teatro-capaz-production.up.railway.app/**.
8. En el primer arranque el volumen está vacío: el servidor **copia los archivos de `datos/` del repositorio** a `/data`. Desde ahí, cada venta, alta o cambio queda guardado en el volumen y sobrevive a reinicios y nuevos despliegues.

**Restablecer los datos**: ingresá como `admin@gmail.com` → menú del usuario → **Restablecer datos de ejemplo**. Se regeneran los datos de ejemplo dentro del volumen. Actualizar el repositorio *no* pisa los datos del volumen.

**Alternativa: Render.** El repositorio trae `render.yaml` (Blueprint: *New* → *Blueprint* → elegir el repo). Usa un disco en `/var/data` con `DATA_DIR=/var/data`, pero **los discos de Render son pagos**. En el plan gratuito hay que quitar el bloque `disk` y la variable `DATA_DIR`: la app funciona, pero los datos son efímeros (se pierden en cada reinicio y vuelven a los de `datos/`).

**Vercel no sirve** para este prototipo: sus funciones corren sobre un sistema de archivos de solo lectura (el guardado de `datos/*.txt` falla), no mantienen estado entre pedidos y no sostienen la conexión en tiempo real con las pestañas abiertas.

---

## Recorrido sugerido para la presentación

1. **Inicio**: el telón se abre; próximas funciones y beneficio de socios.
2. **Cartelera**: destacadas, buscador, filtros (género, fechas, sala, precio, con lugares) y géneros.
3. **Función**: mapa de la sala (350 plateas + 250 palcos), sectores con precio, “Elegir las mejores”.
4. **Compra online** con `socio@gmail.com`: el 30 % se aplica solo → resumen → plataforma de pagos externa (tarjeta, QR o transferencia). La venta **se registra solo cuando el pago es aprobado**: si el pago se rechaza (tarjeta terminada en `0000` o “Simular rechazo”) no se registra nada. Con el pago aprobado se vuelve a verificar la disponibilidad, se registran venta, entradas y cobro, y se emiten los tickets PDF con QR y el envío por correo.
5. **Mi cuenta**: descargar, reprogramar (misma obra, mismo precio, hasta 48 h antes) o cancelar con reintegro según la anticipación. Un cliente no socio puede asociarse: el sistema verifica el documento, cobra la primera cuota y emite la constancia.
6. **Boletería** con `admin@gmail.com`: venta presencial en el orden del BPMN (función → cantidad → ubicaciones → cliente → cobro → ticket). Probá con el DNI **28444555** (socio con deuda): el sistema informa la deuda y **vende sin descuento**; la cuota se regulariza aparte, en la sección Socios.
7. **Control de ingreso**: validar el código de una entrada (alimenta la asistencia efectiva del informe).
8. **Socios**: alta en el orden del modelo (documento → ¿ya es socio? → datos → importe y cobro → número de socio y alta definitiva → **constancia de asociación** en PDF), cobro de cuotas, consulta de continuidad y baja.
9. **Administración** (`#/admin`, solo administrador): alcances de soporte — Salas, Obras de Teatro, Géneros, Promociones, Tipos de ubicación, RR.HH., Cargos, Países, Provincias y Localidades. Para el video conviene **Administrar Salas** (registrar, modificar, consultar e inhabilitar con motivo).
10. **Programación de funciones** (`#/programacion`): registrar una función (sala habilitada, sin choque de horario, precio por sector), reprogramarla o cancelarla; la cartelera se actualiza sola.
11. **Informes**: los tres reportes pedidos por la cátedra y el listado de control. Abrilos en otra pestaña y hacé una venta: se recalculan en vivo. Exportá a PDF.

> Tip: con dos pestañas abiertas (una en Boletería, otra en la función online) se ve cómo las ubicaciones vendidas en un canal se ocupan al instante en el otro.

---

## Reglas de negocio implementadas

- **Descuento de socio**: 30 % si las cuotas están al día. Lo decide el sistema, no el boletero. Si el socio tiene deuda, se le informa y se vende sin descuento (la cuota no se cobra dentro de la venta).
- **Cobro antes del registro**: ninguna venta (presencial u online) ni alta de socio se registra sin el cobro confirmado. Online, la venta se registra recién cuando la plataforma externa aprueba el pago.
- **Promociones** (“Martes de Teatro” 20 %, “Preventa de Verano” 15 %): no se combinan con el descuento de socio; se aplica el beneficio mayor.
- **Cuota**: vence el día 10 de cada mes. Si cae sábado, domingo o feriado (`datos/feriados.txt`), se corre al primer día hábil. Sin días de gracia.
- **Socio con más de un período adeudado**: se le consulta si sigue. Si sigue, se calcula y cobra el total; si no, se registra la **baja con fecha**.
- **Alta de socio**: se cobra la primera cuota; si el pago se rechaza no se registra nada. Quien ya es socio activo termina en “Persona ya registrada como socio”; quien se había dado de baja se reasocia conservando su número.
- **Compra online**: requiere usuario registrado y mayor de edad; cargo por servicio del 10 %. Si mientras se paga otra persona compra alguna de las ubicaciones, la venta no se registra y se avisa.
- **Reprogramación de entradas**: una vez, a otra función de la misma obra, mismo sector y mismo precio, hasta 48 h antes.
- **Cancelación de entradas**: 15 días o más → 100 %; 7 a 14 días → 50 %; menos de 7 → sin reintegro. El cargo por servicio no se reintegra.
- **Programación**: una función solo se registra en una sala habilitada y sin choque de horario con otra función de esa sala. Una función cancelada deja de ofrecerse.
- **Capacidad**: 5 salas de 600 ubicaciones (platea baja 1–350 y palcos en planta alta 1–250). La Sala 5 figura inhabilitada por mantenimiento (se puede cambiar en Administrar Salas).

Los parámetros se pueden cambiar en `datos/configuracion.txt`.

## Reglas agregadas fuera del enunciado (justificación)

El enunciado del caso no menciona estas tres reglas. Las agregamos como **decisiones de negocio** para que el prototipo se parezca a una venta real; en el informe hay que **justificarlas** como propuesta del equipo (o no mostrarlas en la demo si el docente prefiere ajustarse al caso):

- **Cargo por servicio online del 10 %**: cubre el costo de la plataforma externa de pagos y del envío de tickets electrónicos; la boletería no lo cobra. Se puede poner en 0 en `cargoServicioOnline`.
- **Cancelación con reintegro** (100 % / 50 % / 0 % según la anticipación): el caso dice que las funciones se reprograman o cancelan, pero no qué pasa con el comprador; la política ordena los reclamos.
- **Reprogramación de entradas** (una vez, misma obra y precio, hasta 48 h antes): evita cancelaciones cuando el cliente no puede asistir y mantiene la ocupación.

## Informes

Los tres reportes pedidos por la cátedra van primero, redactados con “Emitir” y con su periodicidad; después, el listado de control de la Entrega 3 y los informes adicionales del grupo.

| Informe | Periodicidad | Destinatario | Nivel |
|---|---|---|---|
| Emitir reporte de ventas de entradas por período (fecha, función, canal, entradas, descuentos e importes; boletería vs. online) | Diario, semanal o mensual | Gerencia Administrativa | Táctico |
| Emitir reporte de asistencia y ocupación por función (vendidas vs. ingresos validados, % sobre la capacidad) | Diario o semanal | Gerencia General | Estratégico |
| Emitir reporte mensual de estado de cuenta y cuotas de socios | Mensual | Departamento de Socios y Gerencia Administrativa | Táctico |
| Emitir listado de pagos confirmados con tickets pendientes de envío | A demanda | Administración y Boletería | Operativo (control) |

**Informes adicionales**: permanencia de socios, funciones más demandadas, demanda y ocupación por función, recaudación por canal y compras de socios y no socios.

Para agregar un informe, sumá un objeto a la lista `INFORMES` en `public/js/vistas/informes.js` con su función `calcular()` (los cálculos de los reportes de la cátedra están en `public/js/informes-calculos.js`).

---

## Estructura

```
server.js                 Servidor mínimo (Node nativo): sitio, archivos de datos, tiempo real y email
railway.json, render.yaml Configuración de despliegue (Railway; Render como alternativa)
esquemas.js               Campos de cada archivo de datos
scripts/generar-datos.js  Datos de ejemplo (ficticios)
datos/*.txt               Un archivo por entidad, un registro por línea, campos separados por |
public/
  index.html, css/estilos.css
  js/estado.js            Carga, guardado en archivos, sesión y roles
  js/reglas.js            Reglas de negocio
  js/programacion-reglas.js  Sala habilitada y choque de horarios
  js/informes-calculos.js Cálculos de los reportes de la cátedra
  js/operaciones.js       Actividades que registran datos (ventas, pagos, cuotas, altas, bajas…)
  js/mapa.js              Mapa de ubicaciones de la sala
  js/pdf.js               Tickets, recibos, constancia de asociación e informes en PDF
  js/vistas/              Inicio, cartelera, función, acceso, compra, cuenta, boletería, informes,
                          administración (#/admin) y programación (#/programacion)
  imagenes/funciones/     Imágenes de las obras (ver abajo)
  vendor/                 Chart.js, jsPDF y qrcode-generator (incluidas, funciona sin internet)
test/                     Pruebas automáticas (npm test)
docs/                     Ajustes entre el informe y el software (.md y .pdf)
PRODUCT.md, DESIGN.md     Producto y sistema visual
```

### Formato de los archivos de datos

```
# Teatro CaPaz S.A. — archivo de socios
# Campos: id | nroSocio | tipoDoc | nroDoc | nombre | apellido | ...
S001|1001|DNI|30111222|Lucía|Fernández|3541 555010|socio@gmail.com|1984-06-15|2025-02-03|activo||
```

La carpeta de datos es `datos/` en local y la indicada en `DATA_DIR` en el despliegue. Al iniciar, el servidor lee todos los archivos a memoria. Cada cambio se guarda en el momento en su archivo y se avisa a todas las pestañas abiertas, que se actualizan solas.

### Imágenes de las funciones

Guardá las imágenes en `public/imagenes/funciones/` con el código de la obra: `O1.jpg` … `O8.jpg` (ver `datos/obras.txt`). Si una imagen no existe, se muestra el marco con la leyenda “Imagen no encontrada”. Para una imagen distinta en una función puntual, completá el campo `imagen` de esa función en `datos/funciones.txt`.

---

Prototipo académico: los pagos son simulados y no hay medidas de seguridad reales (las contraseñas se guardan en texto plano a propósito).
