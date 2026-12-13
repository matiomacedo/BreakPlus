/* Build do frontend (Vite + React): app dos alunos (index.html) e terminal (terminal/index.html).

   Variável (Vercel → Settings → Environment Variables):
     BREAKPLUS_API_URL  ex.: https://breakplus-bvso.onrender.com */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = import.meta.dirname;
const STATIC = ['images', 'icons', 'ProfilePictureUser', 'manifest.webmanifest'];

/** Copia os ficheiros estáticos para dist/ e gera o sw.js com a lista e a versão deste build. */
function staticFiles() {
  return {
    name: 'breakplus-static',
    apply: 'build',
    closeBundle() {
      const dist = path.join(root, 'dist');
      for (const entry of STATIC) fs.cpSync(path.join(root, entry), path.join(dist, entry), { recursive: true });

      const files = fs.readdirSync(dist, { recursive: true })
        .map((file) => file.split(path.sep).join('/'))
        .filter((file) => fs.statSync(path.join(dist, file)).isFile())
        .sort();
      const source = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
      const hash = createHash('sha256').update(source);
      for (const file of files) hash.update(file).update(fs.readFileSync(path.join(dist, file)));

      const assets = files.filter((file) => file.startsWith('assets/')).map((file) => `./${file}`);
      fs.writeFileSync(path.join(dist, 'sw.js'), source
        .replace("'breakplus-dev'", `'breakplus-${hash.digest('hex').slice(0, 12)}'`)
        .replace('const BUILD_ASSETS = [];', `const BUILD_ASSETS = ${JSON.stringify(assets)};`));
    },
  };
}

export default defineConfig(({ command }) => {
  const apiUrl = String(process.env.BREAKPLUS_API_URL || '').trim().replace(/\/+$/, '');
  if (command === 'build' && !apiUrl) throw new Error('Falta BREAKPLUS_API_URL (ex.: https://breakplus-bvso.onrender.com).');

  return {
    appType: 'mpa',
    publicDir: false,
    define: { __API_URL__: JSON.stringify(apiUrl) },
    plugins: [react(), staticFiles()],
    server: { port: 8000, strictPort: true, host: true },      // a porta tem de estar em CORS_ORIGINS
    build: { rollupOptions: { input: ['index.html', 'terminal/index.html'] } },
  };
});
