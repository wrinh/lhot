import { expect, test } from 'bun:test'
import { defaultWaveRatio, editBox, ruler, waveSplit, wheelView } from '../src/lib/timeline'

const wheel = { ctrlKey: false, metaKey: false, shiftKey: false, deltaMode: 0, deltaX: 0, deltaY: 100 }
const view = { start: 1, end: 3, duration: 4 }

test('edit box centers text in wide cells and fits narrow cells at either viewport edge', () => {
  expect(editBox(400, 50, 150)).toEqual({ left: 50, size: 100 })
  expect(editBox(400, -10, 5)).toEqual({ left: 0, size: 76 })
  expect(editBox(400, 390, 410)).toEqual({ left: 324, size: 76 })
  expect(editBox(400, 200, 200)).toEqual({ left: 162, size: 76 })
  expect(editBox(60, 15, 20)).toEqual({ left: 0, size: 60 })
})

test('wave split preserves the time ruler and room for both plots', () => {
  expect(waveSplit(600, defaultWaveRatio).y).toBe(ruler + Math.round((600 - ruler) * 0.345))
  for (const height of [145, 240, 640, 1200]) {
    expect(waveSplit(height, 0).y).toBeGreaterThanOrEqual(ruler + 34)
    expect(waveSplit(height, 1).y).toBeLessThanOrEqual(height - 66)
    expect(waveSplit(height, 0.4).ratio).toBe(0.4)
  }
})

test('plain wheel leaves the view unchanged, Ctrl and Command zoom about the cursor', () => {
  expect(wheelView(wheel, view, 500, 1.5)).toBeUndefined()
  const zoom = wheelView({ ...wheel, ctrlKey: true, deltaY: -100 }, view, 500, 1.5)!
  expect(zoom.end - zoom.start).toBeLessThan(2)
  expect((1.5 - zoom.start) / (zoom.end - zoom.start)).toBeCloseTo(0.25)
  const back = wheelView({ ...wheel, metaKey: true }, { ...view, ...zoom }, 500, 1.5)!
  expect(back.start).toBeCloseTo(1)
  expect(back.end).toBeCloseTo(3)
  const tiny = { ...view, start: 0, end: 0.002 }
  expect(wheelView({ ...wheel, ctrlKey: true, deltaY: -100 }, tiny, 500, 0.001)).toEqual({
    start: 0,
    end: 0.002,
  })
})

test('Shift scrolls horizontally in pixels, lines or pages without changing the span', () => {
  const shift = { ...wheel, shiftKey: true }
  expect(wheelView(shift, view, 400, 2)).toEqual({ start: 1.5, end: 3.5 })
  expect(wheelView({ ...shift, deltaX: -100, deltaY: 0 }, view, 400, 2)).toEqual({
    start: 0.5,
    end: 2.5,
  })
  expect(wheelView({ ...shift, deltaY: -2, deltaMode: 1 }, view, 128, 2)).toEqual({
    start: 0.5,
    end: 2.5,
  })
  expect(wheelView({ ...shift, deltaY: 1, deltaMode: 2 }, view, 400, 2)).toEqual({ start: 2, end: 4 })
  expect(wheelView({ ...wheel, deltaX: -450, deltaY: 0 }, view, 400, 2)).toEqual({ start: 0, end: 2 })
})
