import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/*.zip', '**/.cache/**', '**/.test-output/**'] },
  },
  preview: { host: '0.0.0.0', port: 4173, strictPort: true },
  build: {
    // Keep the local Three distribution in its own cacheable chunk.
    chunkSizeWarningLimit: 800,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
})
