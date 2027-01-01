import { readSound } from './decode'
import { compute } from './pcm'
import {
  blank,
  clamp,
  demo,
  parseGrid,
  decodeGrid,
  indexAt,
  insert,
  removeBoundary,
  type Tier,
} from './grid'
import { nearestZero } from './audio'
import { defaults, measurements, type Tracks, type Row } from './engine'
import { archive, persist, read, unpack } from './storage'
import { t, tr, pref, save, type Key } from './locale.svelte'
import { defaultBands } from './formants'
export const layers = ['spectrogram', 'pitch', 'formants', 'intensity', 'harmonicity', 'pulses'] as const
export type Layer = Exclude<(typeof layers)[number], 'formants'>
export type Range = [number, number]
export type Doc = {
  id: string
  name: string
  rate: number
  duration: number
  tiers: Tier[]
  undo: Tier[][]
  redo: Tier[][]
  tier: number
  a: number
  b: number
  start: number
  end: number
  views: Range[]
  sample: boolean
  derived: Key[]
  path?: Tracks['formants']
  manipulation?: {
    pitch: { time: number; value: number }[]
    duration: { time: number; value: number }[]
    factor: number
  }
}
export type Meta = { version: 1; docs: Doc[]; tabs: string[]; active: string; history: Row[] }
export const stem = (s: string) => s.replace(/\.[^.]+$/, '')
const pcm = new Map<string, Float32Array>()
const dirty = new Set<string>(),
  removed = new Set<string>()
let audio: AudioContext,
  source: AudioBufferSourceNode | undefined,
  frame = 0,
  serial = 0
const initial = (): Meta => ({ version: 1, docs: [], tabs: [], active: '', history: [] })
class Workspace {
  meta = $state<Meta>(initial())
  ready = $state(false)
  doc = $derived(this.meta.docs.find((d) => d.id === this.meta.active))
  samples = $derived(this.doc ? pcm.get(this.doc.id)! : new Float32Array())
  peaks = $state.raw<Float32Array[]>([])
  object = $state<string>('sound')
  picks = $state<string[]>([])
  trackFilter = $state('')
  tier = $derived(this.doc?.tiers[this.doc.tier])
  mark = $derived(this.doc && this.tier ? this.tier.marks[indexAt(this.tier, this.doc.a)] : undefined)
  tracks = $state.raw<Tracks | null>(null)
  override = $state.raw<Tracks['formants']>()
  stats = $derived.by(() => {
    const d = this.doc
    return d
      ? measurements(
          this.tracks && this.override ? { ...this.tracks, formants: this.override } : this.tracks,
          d.a,
          d.b,
          this.params.energy,
        )
      : {}
  })
  params = $state(structuredClone(defaults))
  bands = $state(defaultBands())
  showFormants() {
    if (!this.bands.some(Boolean)) this.bands = defaultBands()
  }
  layers = $state<Record<Layer, boolean>>({
    spectrogram: true,
    pitch: true,
    intensity: true,
    harmonicity: false,
    pulses: false,
  })
  channel = $state(pref('channel') || 'mono')
  target = $state(Number(pref('rate')) || 0)
  dc = $state(pref('dc') === 'true')
  progress = $state(0)
  busy = $state(false)
  modal = $state<Key | null>(null)
  context = $state.raw<{ x: number; y: number; items: Key[]; trigger: HTMLElement } | null>(null)
  menu(e: MouseEvent, items: Key[]) {
    e.preventDefault()
    const trigger = e.currentTarget as HTMLElement
    trigger.focus({ preventScroll: true })
    const rect = trigger.getBoundingClientRect()
    const keyboard = !e.clientX && !e.clientY
    this.context = {
      x: keyboard ? rect.left + 12 : e.clientX,
      y: keyboard ? rect.top + 12 : e.clientY,
      items,
      trigger,
    }
  }
  private generation = 0
  message = $state('')
  error = $state('')
  panel = $state('inspector')
  left = $state(true)
  right = $state(true)
  sync = $state(false)
  picked = $state<string[]>([])
  playing = $state(false)
  position = $state<number | null>(null)
  loop = $state(false)
  volume = $state(0.85)
  gain?: GainNode
  lastView = 0
  constructor() {
    try {
      Object.assign(this.params, JSON.parse(pref('params') || '{}'))
    } catch {}
  }
  notify(text: string) {
    this.message = text
    this.error = ''
  }
  fail(e: unknown) {
    this.error = e instanceof Error ? e.message : String(e)
    console.error(e)
  }
  async start() {
    try {
      const meta = await read<Meta>('meta')
      if (meta) {
        for (const d of meta.docs) {
          const audio = await read<Float32Array>(d.id)
          if (!audio) throw Error('Missing PCM')
          pcm.set(d.id, audio)
        }
        this.meta = meta
        this.picked = meta.active ? [meta.active] : []
        this.picks = meta.active ? [meta.active + '/sound'] : []
        const saved = meta.docs.find((d) => d.id === meta.active)
        this.override = saved?.path
      } else await this.example()
    } catch (e) {
      this.fail(e)
    }
    this.ready = true
  }
  async store() {
    const fresh = new Map([...dirty].map((k) => [k, pcm.get(k)!])),
      deletes = [...removed]
    try {
      await persist($state.snapshot(this.meta), fresh, deletes)
      for (const k of fresh.keys()) dirty.delete(k)
      for (const k of deletes) removed.delete(k)
    } catch (e) {
      this.fail(e)
    }
  }
  async example() {
    const generation = this.generation
    const response = await fetch('/mandarin.wav')
    const [{ samples, sampleRate }] = await readSound(await response.blob(), false, 44100, false)
    if (generation !== this.generation) return
    const d = this.add('Mandarin_01.wav', samples, sampleRate, demo())
    d.derived = ['pitch', 'formants', 'intensity']
    d.sample = true
    d.a = 0.615
    d.b = 0.87
  }
  add(name: string, samples: Float32Array, rate: number, tiers: Tier[] = [blank('Tier 1')]) {
    if (!samples.length) throw Error(t('空音频', 'Empty audio'))
    const id = crypto.randomUUID(),
      duration = samples.length / rate
    pcm.set(id, samples)
    dirty.add(id)
    this.meta.docs.push({
      name,
      id,
      rate,
      duration,
      tiers,
      tier: 0,
      a: 0,
      b: 0,
      start: 0,
      end: duration,
      views: [],
      undo: [],
      redo: [],
      sample: false,
      derived: [],
    })
    this.open(id)
    return this.meta.docs.at(-1)!
  }
  open(id: string) {
    const d = this.meta.docs.find((v) => v.id === id)
    if (!d) return
    const old = this.doc
    this.object = 'sound'
    this.picks = [id + '/sound']
    if (old !== d) {
      this.stop()
      this.tracks = null
      this.override = d.path ? $state.snapshot(d.path) : undefined
      this.peaks = []
    }
    if (this.sync && old) {
      d.a = Math.min(d.duration, old.a)
      d.b = Math.min(d.duration, old.b)
      d.end = Math.min(old.end, d.duration)
      d.start = old.start < d.end ? old.start : 0
    }
    if (!this.meta.tabs.includes(id)) this.meta.tabs.push(id)
    this.meta.active = id
    this.picked = [id]
  }
  closeTab(id: string) {
    this.meta.tabs = this.meta.tabs.filter((k) => k !== id)
    if (this.meta.active === id) {
      this.stop()
      this.meta.active = ''
      this.tracks = null
      this.override = undefined
      this.peaks = []
      this.picks = []
      this.picked = []
      this.busy = false
      this.open(this.meta.tabs.at(-1) ?? '')
    }
  }
  remove(id: string) {
    this.closeTab(id)
    this.meta.docs = this.meta.docs.filter((d) => d.id !== id)
    this.picked = this.picked.filter((k) => k !== id)
    this.picks = this.picks.filter((k) => !k.startsWith(id + '/'))
    pcm.delete(id)
    dirty.delete(id)
    removed.add(id)
  }
  removeSelected() {
    const targets = [...this.picks]
    const active = this.doc
    for (const doc of [...this.meta.docs]) {
      const kinds = targets.filter((k) => k.startsWith(doc.id + '/')).map((k) => k.split('/')[1])
      if (!kinds.length) continue
      if (kinds.includes('sound')) {
        this.remove(doc.id)
        continue
      }
      if (kinds.includes('grid')) this.edit(() => [], doc)
      doc.derived = doc.derived.filter((k) => !kinds.includes(k))
      if (kinds.includes('path')) {
        delete doc.path
        if (doc === this.doc) this.override = undefined
      }
      if (kinds.includes('psola')) delete doc.manipulation
    }
    const next = this.doc ?? (active && this.meta.docs[0])
    if (next) this.open(next.id)
  }
  newProject() {
    this.generation++
    this.stop()
    for (const id of pcm.keys()) removed.add(id)
    pcm.clear()
    dirty.clear()
    this.meta = initial()
    this.picks = []
    this.picked = []
    this.object = 'sound'
    this.tracks = null
    this.override = undefined
    this.peaks = []
    this.sync = this.loop = this.busy = false
    this.progress = 0
    this.panel = 'inspector'
    this.trackFilter = ''
    this.notify(tr('newProject'))
  }
  audio(d: Doc) {
    return pcm.get(d.id)!
  }
  archive() {
    return archive($state.snapshot(this.meta), pcm)
  }
  async importFiles(files: File[]) {
    const generation = this.generation
    let opened = 0
    for (const file of files.sort(
      (a, b) => Number(/\.textgrid$/i.test(a.name)) - Number(/\.textgrid$/i.test(b.name)),
    )) {
      try {
        if (/\.lhot$/i.test(file.name)) {
          const pack = await unpack(file)
          if (generation !== this.generation) return
          const ids = new Map<string, string>()
          for (const doc of pack.meta.docs) {
            const id = crypto.randomUUID()
            ids.set(doc.id, id)
            pcm.set(id, pack.pcm.get(doc.id)!)
            dirty.add(id)
            this.meta.docs.push({ ...doc, id })
          }
          this.meta.history.push(...pack.meta.history)
          for (const tab of pack.meta.tabs) this.open(ids.get(tab)!)
          this.open(ids.get(pack.meta.active)!)
        } else if (/\.textgrid$/i.test(file.name)) {
          const { tiers, duration } = parseGrid(decodeGrid(await file.arrayBuffer()))
          if (generation !== this.generation) return
          const matches = this.meta.docs.filter((d) =>
            [stem(d.name), stem(d.name).replace(/_[LR]$/, '')].some(
              (v) => v.toLowerCase() === stem(file.name).toLowerCase(),
            ),
          )
          if (!matches.length && this.doc) matches.push(this.doc)
          if (!matches.length) throw Error(t('请先导入配对音频', 'Import matching audio first'))
          for (const d of matches) {
            if (Math.abs(duration - d.duration) > 0.05)
              throw Error(t('标注与音频时长不符', 'TextGrid duration mismatch'))
            this.open(d.id)
            this.edit(() => structuredClone(tiers))
            d.tier = 0
          }
        } else {
          const sounds = await readSound(file, this.channel === 'split', this.target, this.dc)
          if (generation !== this.generation) return
          sounds.forEach((audio, i) => {
            const name =
              sounds.length === 1
                ? file.name
                : stem(file.name) + (i === 0 ? '_L' : '_R') + file.name.slice(stem(file.name).length)
            this.add(name, audio.samples, audio.sampleRate)
          })
        }
        opened++
      } catch (e) {
        this.fail(file.name + ' · ' + String(e))
      }
    }
    this.message = t('已导入', 'Imported') + ' ' + opened
  }
  edit(fn: (tiers: Tier[]) => Tier[] | void, d = this.doc) {
    if (!d) return
    const old = $state.snapshot(d.tiers),
      next = structuredClone(old)
    const updated = fn(next) ?? next
    if (JSON.stringify(old) === JSON.stringify(updated)) return
    d.undo.push(old)
    d.redo = []
    d.tiers = updated
    d.tier = clamp(d.tier, 0, Math.max(0, d.tiers.length - 1))
  }
  undo(redo = false) {
    const d = this.doc
    if (!d) return
    const from = redo ? d.redo : d.undo,
      to = redo ? d.undo : d.redo
    if (from.length) {
      to.push(d.tiers)
      d.tiers = from.pop()!
      d.tier = clamp(d.tier, 0, Math.max(0, d.tiers.length - 1))
    }
  }
  changeText(text: string) {
    const d = this.doc,
      tier = this.tier
    if (!d || !tier) return
    const i = indexAt(tier, d.a)
    if (i >= 0)
      this.edit((tiers) => {
        tiers[d.tier].marks[i].text = text
      })
  }
  boundary(remove = false, align = false) {
    const d = this.doc
    if (!d || !this.tier) return
    let at = d.a
    if (align)
      for (const [i, t] of d.tiers.entries())
        if (i !== d.tier) {
          const near = t.marks.find((m) => Math.abs(m.at - at) < (d.end - d.start) * 0.015)
          if (near) {
            at = near.at
            break
          }
        }
    this.edit((tiers) => {
      const tier = tiers[d.tier]
      const ok = remove ? removeBoundary(tier, at) : insert(tier, at, d.duration)
      if (ok) {
        this.select(at)
        this.notify(
          remove
            ? t('已删除边界或点', 'Boundary or point removed')
            : t('已插入边界或点', 'Boundary or point inserted'),
        )
      }
    })
  }
  select(x: number, y = x) {
    const d = this.doc
    if (!d) return
    d.a = clamp(Math.min(x, y), 0, d.duration)
    d.b = clamp(Math.max(x, y), 0, d.duration)
    if (!this.playing) this.position = null
  }
  snap() {
    const d = this.doc
    if (d) this.select(nearestZero(this.samples, d.rate, d.a), nearestZero(this.samples, d.rate, d.b))
  }
  view(start: number, end: number, wheel = false) {
    const d = this.doc
    if (!d) return
    const w = clamp(end - start, Math.min(0.002, d.duration), d.duration)
    if (!wheel || performance.now() - this.lastView > 300) d.views.push([d.start, d.end])
    if (d.views.length > 100) d.views.shift()
    this.lastView = performance.now()
    d.start = clamp(start, 0, d.duration - w)
    d.end = d.start + w
  }
  zoom(k: Key) {
    const d = this.doc
    if (!d) return
    if (k === 'back') {
      const old = d.views.pop()
      if (old) [d.start, d.end] = old
      return
    }
    if (k === 'all') return this.view(0, d.duration)
    if (k === 'sel' && d.b > d.a) return this.view(d.a, d.b)
    const center = (d.a + d.b) / 2,
      half = (d.end - d.start) * (k === 'zoomOut' ? 1 : 0.25)
    this.view(center - half, center + half)
  }
  stop(reset = true) {
    serial++
    cancelAnimationFrame(frame)
    source?.stop()
    source = undefined
    this.playing = false
    if (reset) this.position = null
  }
  async play(start?: number, end?: number, samples?: Float32Array) {
    const d = this.doc
    if (!d) return
    if (this.playing && start === undefined && !samples) {
      this.stop(false)
      return
    }
    const data = samples ?? this.samples
    const a = start ?? (samples ? 0 : d.a),
      b = end ?? (samples ? data.length / d.rate : d.b > d.a ? d.b : d.duration)
    const offset =
      start === undefined && !samples && this.position != null && this.position >= a && this.position < b
        ? this.position
        : a
    if (b <= a) return
    this.stop()
    const token = serial
    audio ??= new AudioContext()
    await audio.resume()
    if (token !== serial) return
    const from = Math.floor(a * d.rate),
      slice = data.subarray(from, Math.ceil(b * d.rate))
    const buffer = audio.createBuffer(1, slice.length, d.rate)
    buffer.getChannelData(0).set(slice)
    source = audio.createBufferSource()
    source.buffer = buffer
    this.gain = audio.createGain()
    this.gain.gain.value = this.volume
    source.connect(this.gain).connect(audio.destination)
    source.loop = this.loop
    const time = audio.currentTime
    source.onended = () => {
      if (token === serial) this.stop()
    }
    source.start(0, offset - a)
    this.playing = true
    const update = () => {
      if (token === serial && source) {
        source.loop = this.loop
        this.gain!.gain.value = this.volume
        this.position = a + ((audio.currentTime - time + offset - a) % (b - a))
        frame = requestAnimationFrame(update)
      }
    }
    update()
  }
  saveParams() {
    save('params', JSON.stringify(this.params))
  }
}
export const ws = new Workspace()
export function register(k: Key) {
  const d = ws.doc
  if (d && !d.derived.includes(k)) d.derived.push(k)
}
export function publish(k: Key) {
  const modes: Partial<Record<Key, string>> = {
    spectrogram: 'Linear',
    mel: 'Mel',
    bark: 'Bark',
    power: 'CPPS',
  }
  if (modes[k]) {
    ws.params.mode = modes[k]!
    ws.layers.spectrogram = true
  } else if (k === 'formants') ws.showFormants()
  else if (layers.includes(k as Layer)) ws.layers[k as Layer] = true
  register(k)
  if (ws.doc) {
    ws.object = k
    ws.picks = [ws.doc.id + '/' + k]
  }
  ws.notify(tr(k))
}
export function act(k: Key) {
  const d = ws.doc
  switch (k) {
    case 'play':
    case 'pause':
      ws.play()
      break
    case 'close':
      if (d) ws.closeTab(d.id)
      break
    case 'remove':
      if (ws.picks.length) ws.modal = k
      break
    case 'open':
      document.getElementById('files')?.click()
      break
    case 'sample':
      ws.example().catch((e) => ws.fail(e))
      break
    case 'archive':
      ws.archive().catch((e) => ws.fail(e))
      break
    case 'undo':
    case 'redo':
      ws.undo(k === 'redo')
      break
    case 'insert':
    case 'merge':
      ws.boundary(k === 'merge')
      break
    case 'snap':
      ws.snap()
      break
    case 'all':
    case 'zoomIn':
    case 'zoomOut':
    case 'sel':
    case 'back':
      ws.zoom(k)
      break
    case 'objects':
      ws.left = !ws.left
      break
    case 'inspector':
      ws.right = !ws.right
      break
    case 'lock':
      ws.sync = !ws.sync
      break
    case 'data':
      ws.trackFilter = ''
      ws.modal = 'data'
      break
    case 'publish':
      publish('pitch')
      break
    case 'history':
      ws.panel = 'history'
      ws.right = true
      break
    case 'measure':
      if (d) {
        const a = d.a,
          b = d.b,
          pcm = ws.samples.subarray(
            Math.floor(a * d.rate),
            Math.max(Math.floor(a * d.rate) + 1, Math.ceil(b * d.rate)),
          )
        const history = ws.meta.history
        const row = { Sound: d.name, start: a, end: b, duration: b - a, ...ws.stats }
        compute(pcm, 'stats', b - a)
          .then((stats) => history.unshift({ ...row, ...stats }))
          .catch((e) => ws.fail(e))
        act('history')
      }
      break
    case 'newGrid':
      ws.edit(() => [blank('Tier 1')])
      break
    default:
      ws.modal = k
  }
}
