import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import personalizarMenuHandler from './api/personalizar-menu.js'
import formatearNotaHandler from './api/formatear-nota.js'

const LOCAL_API_ROUTES = [
  ['/api/personalizar-menu', personalizarMenuHandler],
  ['/api/formatear-nota', formatearNotaHandler],
];

function apiMiddlewarePlugin() {
  return {
    name: 'local-api-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const match = req.url && LOCAL_API_ROUTES.find(([prefix]) => req.url.startsWith(prefix));
        if (match) {
          const [prefix, routeHandler] = match;
          let body = '';
          req.on('data', chunk => {
            body += chunk;
          });
          req.on('end', async () => {
            try {
              req.body = body ? JSON.parse(body) : {};
            } catch (e) {
              req.body = body;
            }
            try {
              await routeHandler(req, res);
            } catch (err) {
              console.error(`Error en middleware ${prefix}:`, err);
              if (!res.writableEnded) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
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

