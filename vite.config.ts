import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { generatePlex } from './build/plex.ts'
export default defineConfig({
  plugins: [
    {
      name: 'lhot-plex',
      async config(_, env) {
        if (!env.isPreview) await generatePlex()
      },
    },
    svelte(),
    {
      name: 'lhot-offline',
      apply: 'build',
      closeBundle() {
        const files = readdirSync('dist', { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile() && f.name !== 'sw.js' && !f.name.startsWith('IBMPlexSansSC-'))
          .map((f) => (f.parentPath + '/' + f.name).replaceAll('\\', '/').replace(/^dist/, ''))
          .map((path) => (path === '/index.html' ? '/' : path))
        writeFileSync(
          'dist/sw.js',
          'const CACHE="lhot-' +
            Date.now() +
            '", files=' +
            JSON.stringify(files) +
            ';\n' +
            readFileSync('src/sw.js', 'utf8'),
        )
      },
    },
  ],
  build: { target: 'esnext' },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@wrinh/ngan'] },
})
