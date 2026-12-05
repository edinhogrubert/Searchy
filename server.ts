import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './src/server/routes/api.router.ts';
import { seedDatabaseIfEmpty } from './src/db/seed.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = process.env.NODE_ENV !== 'production';
const PORT = Number(process.env.PORT) || 3000;

async function bootstrap() {
  await seedDatabaseIfEmpty();
  const app = express();

  // Parsing de JSON e URL Encoded
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Middleware de Log e Request Tracking
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      if (req.path.startsWith('/api')) {
        console.log(`[API] ${req.method} ${req.path} -> ${res.statusCode} (${duration}ms)`);
      }
    });
    next();
  });

  // Servir pasta local de uploads (armazenamento local gratuito sem cobrança externa)
  const uploadsPath = path.resolve(process.env.STORAGE_PATH || path.resolve(process.cwd(), 'uploads'));
  const fs = await import('fs');
  fs.mkdirSync(uploadsPath, { recursive: true });
  app.use('/uploads', express.static(uploadsPath, {
    maxAge: '365d',
    immutable: true,
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }));

  // Rotas da API REST do Monólito Modular
  app.use('/api/v1', apiRouter);

  // Integração com Vite (Desenvolvimento vs. Produção)
  if (isDev) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Modo de produção: servir arquivos estáticos construídos
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`🚀 AURA | Moda D2C Monólito Modular em execução`);
    console.log(`📍 URL: http://0.0.0.0:${PORT}`);
    console.log(`📦 Armazenamento Local: ${uploadsPath}`);
    console.log(`🌐 Ambiente: ${process.env.NODE_ENV || 'development'}`);
    console.log(`====================================================`);
  });
}

bootstrap().catch(err => {
  console.error('[FATAL] Erro ao inicializar o servidor:', err);
  process.exit(1);
});
