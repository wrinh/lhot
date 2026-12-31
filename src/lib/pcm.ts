import type { Row } from './engine'
let serial = 0
let worker: Worker
const pending = new Map<number, { ok: (val: any) => void; fail: (e: unknown) => void }>()
export function compute(samples: Float32Array, kind: 'peaks', duration?: number): Promise<Float32Array[]>
export function compute(samples: Float32Array, kind: 'stats', duration: number): Promise<Row>
export function compute(
  samples: Float32Array,
  kind: 'robust' | 'robust_slow' | 'least_squares',
): Promise<{ slope: number | null; intercept: number | null }>
export function compute(samples: Float32Array, kind: string, duration = 0) {
  if (!worker) {
    worker = new Worker(new URL('./pcm.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      pending.get(data.id)?.ok(data.levels ?? data.stats)
      pending.delete(data.id)
    }
    worker.onerror = (e) => {
      for (const p of pending.values()) p.fail(e.message)
      pending.clear()
    }
  }
  return new Promise((ok, fail) => {
    const id = ++serial,
      copy = samples.slice()
    pending.set(id, { ok, fail })
    worker.postMessage({ id, kind, duration, samples: copy }, [copy.buffer])
  })
}
