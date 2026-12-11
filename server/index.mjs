import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ensureReady, storageMode } from './db.mjs';
import { router } from './routes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

// Guarantee DB schema & seed are initialized before any API request (serverless-safe!)
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureReady();
    next();
  } catch (err) {
    next(err);
  }
});

app.use('/api', router);

app.use((err, _req, res, _next) => {
  console.error('API Error:', err);
  res.status(500).json({ error: err?.message || 'Internal Server Error' });
});

// Serve built frontend in local / desktop server mode
if (!process.env.VERCEL) {
  const distDir = path.join(__dirname, '..', 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { dotfiles: 'allow' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile('index.html', { root: distDir, dotfiles: 'allow' });
    });
  }

  const PORT = Number(process.env.PORT || 3456);
  ensureReady().then(() => {
    app.listen(PORT, () => {
      console.log(`jBeauty Clinic POS server (${storageMode}) listening on http://localhost:${PORT}`);
    });
  });
}

export default app;
