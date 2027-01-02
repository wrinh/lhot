import '@fontsource-variable/ibm-plex-sans/standard.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/charis-sil/400.css'
import './app.css'
import { mount } from 'svelte'
import wasm from '@wrinh/ngan/ngan.wasm?url'
import { init } from './lib/engine'
import App from './App.svelte'
import { ui } from './lib/locale.svelte'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const sw = navigator.serviceWorker
  const entry = new URL(import.meta.url).pathname
  sw.addEventListener('message', ({ data }) => {
    if (data?.type === 'lhot:activated') ui.updateReady = data.entry !== entry
  })
  sw.register('/sw.js', { updateViaCache: 'none' })
    .then((registration) => {
      let checked = Date.now()
      const check = () => {
        if (document.hidden || !navigator.onLine || Date.now() - checked < 15 * 60_000) return
        checked = Date.now()
        registration.update().catch(console.warn)
      }
      document.addEventListener('visibilitychange', check)
      window.addEventListener('online', check)
      setInterval(check, 15 * 60_000)
    })
    .catch(console.warn)
}
async function compileWasm(url: string) {
  const options = { builtins: ['js-string'] }
  const compileStreaming = WebAssembly.compileStreaming as
    | ((source: Promise<Response>, options: { builtins: string[] }) => Promise<WebAssembly.Module>)
    | undefined
  if (compileStreaming) {
    try {
      return await compileStreaming(fetch(url), options)
    } catch {}
  }
  const response = await fetch(url)
  if (!response.ok) throw Error(`Wasm ${response.status}`)
  return (
    WebAssembly.compile as (
      input: BufferSource,
      options: { builtins: string[] },
    ) => Promise<WebAssembly.Module>
  )(await response.arrayBuffer(), options)
}

function renderNotice(target: HTMLElement) {
  const main = document.createElement('main')
  main.className = 'notice'
  const h1 = document.createElement('h1')
  h1.textContent = 'Lhot'
  const zh = document.createElement('p')
  zh.lang = 'zh-CN'
  zh.textContent = '无法启动声学引擎。请检查网络和浏览器是否支持WasmGC与js-string。'
  const en = document.createElement('p')
  en.lang = 'en'
  en.textContent =
    'Unable to start the audio engine. Check connectivity and support for WasmGC and js-string.'
  const support = document.createElement('p')
  support.textContent = 'Chrome / Edge 130+ · Firefox 134+ · Safari 18.4+'
  main.append(h1, zh, en, support)
  target.replaceChildren(main)
}

const target = document.getElementById('app')!
try {
  const module = await compileWasm(wasm)
  if (WebAssembly.Module.imports(module).some((i) => i.module === 'wasm:js-string'))
    throw Error('js-string')
  init(module)
  mount(App, { target })
  // Load non-UI CJK split font rules after mount so they never block first paint.
  void import('../.vite/sc-fallback.css')
  // Conditionally polyfill native <input type="checkbox" switch> where unsupported.
  if (!('switch' in HTMLInputElement.prototype)) void import('input-switch-polyfill')
} catch (error) {
  console.error(error)
  renderNotice(target)
}
