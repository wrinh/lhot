import { startMicrophoneStream, type StreamFrameResult } from '@wrinh/ngan'
import { microphoneEngine, workletUrl } from './engine'

export const liveRate = 16000
export const historySeconds = 5
export const hopSeconds = 0.025
export const frameCount = Math.round(historySeconds / hopSeconds)
export const maxHz = 5000
export type LiveSource = 'mic' | 'tab' | 'sound'
export type LiveFrame = StreamFrameResult & { peak: number; spectrum: Uint8Array }

export function pushFrame<T>(history: T[], frame: T) {
  if (history.length >= frameCount) history.shift()
  history.push(frame)
}

export async function startLive(
  source: LiveSource,
  sound: { samples: Float32Array; rate: number } | undefined,
  signal: AbortSignal,
  onFrame: (frame: LiveFrame) => void,
  onEnd: (error?: unknown) => void,
) {
  const context = new AudioContext()
  let input: MediaStream | undefined
  let player: AudioBufferSourceNode | undefined
  let handle: Awaited<ReturnType<typeof startMicrophoneStream>> | undefined
  let paused = false
  function release() {
    if (player) player.onended = null
    void handle?.stop()
    input?.getTracks().forEach((track) => track.stop())
    if (context.state !== 'closed') void context.close().catch(() => {})
  }
  signal.addEventListener('abort', release, { once: true })
  try {
    if (source === 'sound') {
      if (!sound) throw new Error('No sound')
      const output = context.createMediaStreamDestination()
      input = output.stream
      player = context.createBufferSource()
      player.buffer = context.createBuffer(1, sound.samples.length, sound.rate)
      player.buffer.getChannelData(0).set(sound.samples)
      player.connect(output)
      player.onended = () => onEnd()
    } else if (source === 'tab') {
      // The picker requires video. Discard it immediately and only connect audio.
      input = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
      input.getVideoTracks().forEach((track) => track.stop())
    } else {
      input = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
    }
    signal.throwIfAborted()
    const track = input.getAudioTracks()[0]
    if (!track || track.readyState === 'ended') throw new DOMException('No audio track', 'NotFoundError')
    track.addEventListener('ended', () => onEnd(), { signal })
    const engine = await microphoneEngine()
    signal.throwIfAborted()
    const analyser = context.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0
    analyser.minDecibels = -95
    analyser.maxDecibels = -20
    context.createMediaStreamSource(input).connect(analyser)
    const bins = Math.ceil((maxHz * analyser.fftSize) / context.sampleRate)
    let peak = 0
    handle = await startMicrophoneStream(engine, {
      mediaStream: input,
      audioContext: context,
      workletUrl,
      sampleRate: liveRate,
      historyDurationSeconds: historySeconds,
      hopDurationSeconds: hopSeconds,
      pitchFloor: 60,
      pitchCeiling: 600,
      onChunk(samples) {
        peak = 0
        for (const value of samples) peak = Math.max(peak, Math.abs(value))
      },
      onFrame(frame) {
        if (signal.aborted || paused) return
        const spectrum = new Uint8Array(bins)
        analyser.getByteFrequencyData(spectrum)
        onFrame({ ...frame, peak, spectrum })
      },
      onError: onEnd,
    })
    signal.throwIfAborted()
    player?.start()
    const session = handle.session
    return {
      recent: () => Float32Array.from(session.getRecentSamples(historySeconds)),
      async pause(value: boolean) {
        paused = value
        if (value) await context.suspend()
        else await context.resume()
      },
    }
  } catch (error) {
    signal.removeEventListener('abort', release)
    release()
    throw error
  }
}
