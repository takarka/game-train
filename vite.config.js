import { rmSync } from 'node:fs';
import { defineConfig } from 'vite';
// Готовая игра собирается в корень репозитория: оттуда её берёт GitHub Pages (Deploy from a branch, main, / root).
// Исходная страница — src/index.html; index.html и assets/ в корне руками не менять.
export default defineConfig({
  root: 'src',
  base: './', // относительные пути: игру можно положить в любую папку хостинга
  build: { outDir: '..', emptyOutDir: false, chunkSizeWarningLimit: 7000 },
  plugins: [{ name: 'clean-assets', apply: 'build', buildStart() { rmSync(new URL('./assets', import.meta.url), { recursive: true, force: true }); } }],
});
