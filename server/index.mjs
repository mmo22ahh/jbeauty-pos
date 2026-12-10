import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initSchema, seedIfEmpty, seedAppointmentsIfEmpty } from './db.mjs';
import { router } from './routes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

initSchema();
seedIfEmpty();
seedAppointmentsIfEmpty();

export const app = express();
app.use(cors());
app.use(express.json());

app.use('/api', router);

// Serve built frontend in local / traditional server mode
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
  app.listen(PORT, () => {
    console.log(`jBeauty Clinic POS server listening on http://localhost:${PORT}`);
  });
}

export default app;
