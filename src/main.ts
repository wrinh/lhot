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
const target = document.getElementById('app')!
try {
  const bytes = await (await fetch(wasm)).arrayBuffer()
  const module = await (
    WebAssembly.compile as (
      input: BufferSource,
      options: { builtins: string[] },
    ) => Promise<WebAssembly.Module>
  )(bytes, { builtins: ['js-string'] })
  if (WebAssembly.Module.imports(module).some((i) => i.module === 'wasm:js-string'))
    throw Error('js-string')
  init(module)
  mount(App, { target })
} catch (error) {
  console.error(error)
  target.innerHTML =
    '<main class="notice"><h1>Lhot</h1><p lang="zh-CN">无法启动声学引擎。请检查网络和浏览器是否支持WasmGC与js-string。</p><p lang="en">Unable to start the audio engine. Check connectivity and support for WasmGC and js-string.</p><p>Chrome / Edge 130+ · Firefox 134+ · Safari 18.4+</p></main>'
}
