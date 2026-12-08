import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
/** Build for hosting inside a sandboxed frame (opaque origin): one classic script (no module/CORS fetch of the bundle), no service worker. `npx vite build -c vite.artifact.config.ts` */
const classic = (): Plugin => ({ name: 'classic-script', enforce: 'post', transformIndexHtml: { order: 'post', handler: (h) => h.replace(/<script type="module" crossorigin/g, '<script defer').replace(/<link rel="modulepreload"[^>]*>/g, '').replace(/ crossorigin/g, '') } });
export default defineConfig({ base: './', plugins: [react(), classic()], build: { outDir: 'dist-artifact', rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } } } });
