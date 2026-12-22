import { defineConfig } from 'vite';
// Относительные пути: собранную игру можно положить в любую папку хостинга.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 900 } });
