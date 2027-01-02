import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
export default defineConfig({
  plugins: [
    {
      name: 'lhot-switch-polyfill',
      transform(code, id) {
        if (!id.endsWith('input-switch-polyfill.js')) return
        return (
          "import __switchCss from './input-switch-polyfill.css?raw'\n" +
          code.replace(
            /fetch\(import\.meta\.resolve\('\.\/input-switch-polyfill\.css'\)\)\s*\.then\(\(r\) => r\.text\(\)\)/,
            'Promise.resolve(__switchCss)',
          )
        )
      },
    },
    svelte(),
    {
      name: 'lhot-offline',
      apply: 'build',
      transformIndexHtml(html, ctx) {
        const wasm = Object.keys(ctx.bundle ?? {}).find((name) => name.endsWith('.wasm'))
        if (!wasm) return html
        return {
          html,
          tags: [
            {
              tag: 'link',
              attrs: { rel: 'preload', href: '/' + wasm, as: 'fetch', crossorigin: true },
              injectTo: 'head',
            },
          ],
        }
      },
      closeBundle() {
        const files = readdirSync('dist', { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile() && f.name !== 'sw.js' && f.name !== '_headers')
          .map((f) => (f.parentPath + '/' + f.name).replaceAll('\\', '/').replace(/^dist/, ''))
          .map((path) => (path === '/index.html' ? '/' : path))
        const html = readFileSync('dist/index.html', 'utf8')
        const entry = html.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)?.[1]
        if (!entry) throw new Error('Missing app entry in production HTML')
        writeFileSync(
          'dist/sw.js',
          'const CACHE="lhot-' +
            Date.now() +
            '", files=' +
            JSON.stringify(files) +
            ', ENTRY=' +
            JSON.stringify(entry) +
            ';\n' +
            readFileSync('src/sw.js', 'utf8'),
        )
        const scriptHashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
          .map((m) => m[1])
          .filter((body) => body.trim().length > 0)
          .map((body) => `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`)
        const csp = [
          "default-src 'self'",
          `script-src 'self' ${scriptHashes.join(' ')} 'wasm-unsafe-eval'`.replace(/\s+/g, ' '),
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "img-src 'self' data: blob:",
          "font-src 'self' data: https://fonts.gstatic.com",
          "connect-src 'self' https://fonts.gstatic.com",
          "media-src 'self' blob:",
          "worker-src 'self'",
          "object-src 'none'",
          "base-uri 'none'",
          "frame-ancestors 'none'",
          "form-action 'self'",
        ].join('; ')
        const headers = readFileSync('dist/_headers', 'utf8').trimEnd()
        writeFileSync('dist/_headers', `${headers}\n  Content-Security-Policy: ${csp}\n`)
      },
    },
  ],
  build: { target: 'esnext' },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@wrinh/ngan'] },
})
