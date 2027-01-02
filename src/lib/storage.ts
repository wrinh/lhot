import type { Zippable, Unzipped } from 'fflate'
import { download } from './audio'
import type { Meta } from './workspace.svelte'
export const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('lhot', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('session')
  req.onerror = () => reject(req.error)
  req.onsuccess = () => resolve(req.result)
})
export async function read<T>(key: string) {
  const conn = await db
  return new Promise<T | undefined>((ok, fail) => {
    const req = conn.transaction('session').objectStore('session').get(key)
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
  })
}
export async function persist(meta: Meta, pcm: Map<string, Float32Array>, removed: string[]) {
  const conn = await db
  await new Promise<void>((ok, fail) => {
    const tx = conn.transaction('session', 'readwrite')
    const store = tx.objectStore('session')
    for (const [id, samples] of pcm) store.put(samples, id)
    for (const id of removed) store.delete(id)
    store.put(meta, 'meta')
    tx.oncomplete = () => ok()
    tx.onabort = () => fail(tx.error)
  })
}
export async function archive(meta: Meta, pcm: Map<string, Float32Array>) {
  const { zip, strToU8 } = await import('fflate')
  const files: Zippable = { 'lhot.json': strToU8(JSON.stringify(meta)) }
  for (const [id, samples] of pcm)
    files[id + '.f32'] = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
  const bytes = await new Promise<Uint8Array>((ok, fail) =>
    zip(files, { level: 1 }, (e, b) => (e ? fail(e) : ok(b))),
  )
  download('workspace.lhot', new Uint8Array(bytes))
}
export async function unpack(file: File) {
  const { unzip, strFromU8 } = await import('fflate')
  const input = new Uint8Array(await file.arrayBuffer())
  const files = await new Promise<Unzipped>((ok, fail) => unzip(input, (e, b) => (e ? fail(e) : ok(b))))
  const meta: Meta = JSON.parse(strFromU8(files['lhot.json']))
  if (meta.version !== 1 || !Array.isArray(meta.docs)) throw Error('Invalid Lhot archive')
  const pcm = new Map<string, Float32Array>()
  for (const d of meta.docs) {
    if (!files[d.id + '.f32'] || !(d.rate > 0) || !Array.isArray(d.tiers) || typeof d.name !== 'string')
      throw Error('Invalid audio')
    pcm.set(d.id, new Float32Array(files[d.id + '.f32'].slice().buffer))
  }
  return { meta, pcm }
}
