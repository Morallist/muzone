import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Локальный плагин для эмуляции Yandex Cloud Functions при запуске npm run dev / npm run preview
const yandexProxyLocalPlugin = () => ({
  name: 'yandex-proxy-local',
  configureServer(server: any) {
    mountYandexHandler(server);
  },
  configurePreviewServer(server: any) {
    mountYandexHandler(server);
  },
});

function mountYandexHandler(server: any) {
  server.middlewares.use(async (req: any, res: any, next: any) => {
    const rawUrl = req.url || '';
    if (!rawUrl.includes('/yc-proxy')) {
      return next();
    }
    try {
      // Динамический импорт CommonJS-модуля yandex-proxy/index.js
      const { createRequire } = await import('module');
      const requireCjs = createRequire(import.meta.url);
      const { handler } = requireCjs('./yandex-proxy/index.js');

      const parsedUrl = new URL(rawUrl, 'http://localhost');
      const queryStringParameters: Record<string, string> = {};
      parsedUrl.searchParams.forEach((v, k) => {
        queryStringParameters[k] = v;
      });

      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(Buffer.from(chunk));
      }
      const bodyStr = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : '';

      const result = await handler(
        {
          httpMethod: req.method || 'GET',
          queryStringParameters,
          body: bodyStr,
          isBase64Encoded: false,
        },
        {}
      );

      res.statusCode = result.statusCode || 200;
      if (result.headers) {
        for (const [k, v] of Object.entries(result.headers)) {
          res.setHeader(k, v as string);
        }
      }
      res.end(result.body || '');
    } catch (err: any) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Local proxy error' }));
    }
  });
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/muzone/',
  plugins: [react(), yandexProxyLocalPlugin()],
  server: {
    port: 3000,
    host: true,
  },
});
