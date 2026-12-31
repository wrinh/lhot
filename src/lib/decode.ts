import { decodeAudio } from '@wrinh/ngan'
// decodeAudioData converts to the context rate even when no resampling was requested.
// Read the encoded rate before creating the context, then let ngan handle channel mixing and resampling.
export async function readSound(file: Blob, split: boolean, target: number, removeDc: boolean) {
  const { parseBlob } = await import('music-metadata')
  const metadata = await parseBlob(file, { skipCovers: true, duration: false }).catch(() => undefined)
  const rate = metadata?.format.sampleRate
  const context = new OfflineAudioContext(
    1,
    1,
    rate && rate >= 8000 && rate <= 96000 ? rate : target || 48000,
  )
  const decoded = await context.decodeAudioData(await file.arrayBuffer())
  const options = { removeDc, targetSampleRate: target || null }
  const channels = split && decoded.numberOfChannels > 1 ? [0, 1] : ['mono' as const]
  return Promise.all(channels.map((channel) => decodeAudio(decoded, { ...options, channel })))
}
