import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import personalizarMenuHandler from './api/personalizar-menu.js'
import formatearNotaHandler from './api/formatear-nota.js'
import escanearDocumentoHandler from './api/escanear-documento.js'

const LOCAL_API_ROUTES = [
  ['/api/personalizar-menu', personalizarMenuHandler],
  ['/api/formatear-nota', formatearNotaHandler],
  ['/api/escanear-documento', escanearDocumentoHandler],
];

// Alinea el entorno local con el límite real de payload de Vercel Serverless Functions (4.5 MB)
const MAX_LOCAL_BODY_BYTES = Math.floor(4.5 * 1024 * 1024);

function apiMiddlewarePlugin() {
  return {
    name: 'local-api-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const match = LOCAL_API_ROUTES.find(([route]) => pathname === route);
        if (match) {
          const [route, routeHandler] = match;
          const chunks = [];
          let bodyBytes = 0;
          let tooLarge = false;
          let aborted = false;

          req.on('aborted', () => {
            aborted = true;
          });

          req.on('error', (err) => {
            aborted = true;
            console.error(`Error de stream en middleware ${route}:`, err?.message || err);
            if (!res.writableEnded) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ error: 'Solicitud interrumpida al recibir los datos.' }));
            }
          });

          req.on('data', chunk => {
            if (aborted || tooLarge) return;
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            bodyBytes += buf.length;
            if (bodyBytes > MAX_LOCAL_BODY_BYTES) {
              tooLarge = true;
              chunks.length = 0;
              return;
            }
            chunks.push(buf);
          });

          req.on('end', async () => {
            if (aborted || res.writableEnded) return;
            if (tooLarge) {
              res.statusCode = 413;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ error: 'El archivo excede el límite máximo de 4.5 MB permitido por el servidor.' }));
              return;
            }
            const rawBody = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : '';
            try {
              req.body = rawBody ? JSON.parse(rawBody) : {};
            } catch {
              req.body = rawBody;
            }
            try {
              await routeHandler(req, res);
            } catch (err) {
              console.error(`Error en middleware ${route}:`, err);
              if (!res.writableEnded) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({ error: 'Error procesando la solicitud en el servidor.' }));
              }
            }
          });
          return;
        }
        next();
      });
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), apiMiddlewarePlugin()],
})
