import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        about: fileURLToPath(new URL('./about/index.html', import.meta.url)),
        notFound: fileURLToPath(new URL('./404.html', import.meta.url)),
        clock: fileURLToPath(new URL('./clock/index.html', import.meta.url)),
        lorenz: fileURLToPath(new URL('./lorenz/index.html', import.meta.url)),
        chaoticCharacters: fileURLToPath(new URL('./chaotic-characters/index.html', import.meta.url)),
        sacredGeometry: fileURLToPath(new URL('./sacred-geometry/index.html', import.meta.url)),
        neuralPhysarum: fileURLToPath(new URL('./neural-physarum/index.html', import.meta.url)),
        sonicBin: fileURLToPath(new URL('./sonic-bin/index.html', import.meta.url)),
      },
    },
  },
});
