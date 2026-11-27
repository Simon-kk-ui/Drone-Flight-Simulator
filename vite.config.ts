import { defineConfig } from 'vite';

export default defineConfig({
  server: { watch: { ignored: ['**/.qa/**'] } },
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
});
