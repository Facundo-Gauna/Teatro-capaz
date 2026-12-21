// Función de Vercel: atiende todos los pedidos /api/* (ver "rewrites" en vercel.json).
// Los archivos de public/ los sirve directamente la CDN de Vercel.
const { manejar } = require('../lib/aplicacion');

module.exports = manejar;
