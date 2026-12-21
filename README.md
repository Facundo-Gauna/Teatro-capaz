# Teatro CaPaz S.A. — Prototipo del Sistema de Información

TPI de **Sistemas y Procesos de Negocio** · Ingeniería en Sistemas de Información · UTN FRVM
Desarrollado por **Punto y Hacha** — *“Tenemos el truco para elevar tu empresa”*

**Demo en línea:** [https://teatro-capaz-production.up.railway.app/](https://teatro-capaz-production.up.railway.app/)

Prototipo funcional del Sistema de Información del Teatro CaPaz S.A. Su objetivo es brindar información sobre los procesos de **Venta de Entradas**, **Programación de Funciones** y **Asociación de Socios** para el nivel operativo, táctico y estratégico del teatro.

El análisis, los modelos y la justificación de las decisiones de diseño se encuentran en el informe del trabajo práctico.

---

## Funcionalidades

- **Venta de entradas online**: cartelera con búsqueda y filtros, mapa de ubicaciones de la sala, pago mediante plataforma externa (simulada) y emisión de tickets PDF con código QR.
- **Venta en boletería**: venta presencial con verificación de la condición de socio y cobro antes del registro.
- **Control de ingreso**: validación del código de cada entrada.
- **Socios**: alta con cobro de la primera cuota y constancia de asociación, cobro de cuotas, consulta de continuidad y baja.
- **Programación de funciones**: registro, reprogramación y cancelación de funciones, verificando sala habilitada y choques de horario.
- **Administración**: datos de soporte (salas, obras, géneros, promociones, tipos de ubicación, personal, cargos y localidades).
- **Informes para la Gerencia**: ventas por período, asistencia y ocupación por función, estado de cuenta de socios y listado de tickets pendientes de envío, con gráficos y exportación a PDF. Se actualizan en tiempo real.

## Usuarios de prueba

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador (acceso completo) | admin@gmail.com | admin |
| Boletero | boletero@gmail.com | boletero |
| Encargado (informes) | encargado@gmail.com | encargado |
| Cliente socio al día | socio@gmail.com | 1234 |
| Cliente socio con deuda | deudor@gmail.com | 1234 |
| Cliente no socio | cliente@gmail.com | 1234 |

También es posible registrar una cuenta nueva desde **Registrarse**. El administrador puede restablecer los datos de ejemplo desde el menú de usuario.

## Ejecución local

Requiere **Node.js 18 o superior**, sin dependencias adicionales.

```bash
node server.js
```

Luego abrir **http://localhost:3000**. Las pruebas automáticas se ejecutan con `npm test`.

## Despliegue en Vercel

El repositorio se despliega en Vercel sin configuración adicional (ver `vercel.json`):

- Los archivos de `public/` los sirve directamente la CDN de Vercel.
- Los pedidos `/api/*` los atiende la función `api/index.js`, que usa el mismo código que el servidor local (`lib/aplicacion.js`).
- Como las funciones de Vercel no tienen un disco que se conserve, los archivos de datos se guardan en un almacén **Vercel Blob** privado, con el mismo formato `.txt` (un archivo por entidad, dentro de la carpeta `datos/`). La primera vez se copian los `.txt` del repositorio.
- En Vercel las pestañas abiertas consultan cada 10 segundos si cambió algún archivo, en lugar de mantener una conexión abierta con el servidor.

Variables de entorno del proyecto en Vercel:

| Variable | Uso |
|---|---|
| `BLOB_READ_WRITE_TOKEN` | La crea Vercel al conectar el almacén Blob al proyecto. Si no existe, los datos se guardan en la carpeta local. |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Opcionales: envío real de entradas y recibos por correo (ver `.env.example`). |

## Tecnologías

HTML, CSS y JavaScript sin frameworks; servidor en Node.js. Los datos se almacenan en **archivos de texto** (un archivo por entidad, sin base de datos). Se incluyen localmente Chart.js, jsPDF y qrcode-generator.

---

*Prototipo académico: los pagos son simulados y no incluye medidas de seguridad de un sistema en producción.*
