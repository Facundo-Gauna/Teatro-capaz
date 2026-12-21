// Teatro CaPaz S.A. — servidor mínimo del prototipo (ejecución local)
// Sirve el sitio y guarda los datos en archivos de texto (sin base de datos).
// Solo usa módulos nativos de Node. El envío real de email es opcional (nodemailer + .env).
// En Vercel no se usa este archivo: los pedidos /api/* los atiende api/index.js
// y los datos se guardan en Vercel Blob (ver lib/almacen.js).

const http = require('http');
const { manejar, preparar, almacen, emailReal } = require('./lib/aplicacion');

const PUERTO = Number(process.env.PORT) || 3000;
const servidor = http.createServer(manejar);

// Prepara (o siembra) los archivos de datos antes del primer pedido
preparar().catch((e) => console.error('  No se pudieron preparar los archivos de datos:', e));

servidor.listen(PUERTO, () => {
  console.log('');
  console.log('  Teatro CaPaz S.A. — prototipo del Sistema de Información');
  console.log(`  Abrí el navegador en  http://localhost:${PUERTO}`);
  console.log(`  Datos: ${almacen.descripcion}`);
  console.log(`  Email: ${emailReal() ? 'envío real con Gmail' : 'simulado (ver README para activarlo)'}`);
  console.log('  Desarrollado por Punto y Hacha — Ctrl+C para detener');
  console.log('');
});

module.exports = servidor;
