import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig(({ mode }) => {
  const demo = loadEnv(mode, '.', 'VITE_').VITE_STATIC_DEMO === 'true'
  const proxy = { '/api': 'http://127.0.0.1:8000', '/static': 'http://127.0.0.1:8000' }
  return {
    base: demo ? './' : '/',
    publicDir: demo ? 'public' : false,
    plugins: [react(), tailwind(), viteStaticCopy({
      targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map(folder => ({
        src: 'node_modules/pdfjs-dist/' + folder,
        dest: 'pdfjs',
      })),
    })],
    server: {
      port: 5173,
      strictPort: true,
      watch: { ignored: ['**/public/demo/**', '**/dist-demo/**'] },
      proxy,
    },
    preview: { proxy },
  }
})
