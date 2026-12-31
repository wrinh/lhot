// Visual trend for the displayed slice. The CPPS number itself always comes from ngan.
export function fitTrend(pairs: Float32Array, method: string) {
  const n = pairs.length / 2
  if (n < 2) return { slope: null, intercept: null }
  const x = (i: number) => pairs[i * 2],
    y = (i: number) => pairs[i * 2 + 1]
  if (method === 'least_squares') {
    let sx = 0,
      sy = 0,
      sxy = 0,
      sxx = 0
    for (let i = 0; i < n; i++) {
      sx += x(i)
      sy += y(i)
      sxy += x(i) * y(i)
      sxx += x(i) ** 2
    }
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx)
    return { slope, intercept: (sy - slope * sx) / n }
  }
  function median(xs: Float64Array) {
    xs.sort()
    return (xs[Math.floor(xs.length / 2)] + xs[Math.floor((xs.length - 1) / 2)]) / 2
  }
  const delta = (i: number, j: number) => (y(j) - y(i)) / (x(j) - x(i))
  const half = Math.floor(n / 2)
  const slopes = new Float64Array(method === 'robust' ? half : (n * (n - 1)) / 2)
  if (method === 'robust') {
    for (let i = 0; i < half; i++) slopes[i] = delta(i, i + n - half)
  } else {
    let k = 0
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) slopes[k++] = delta(i, j)
  }
  const slope = median(slopes)
  return { slope, intercept: median(Float64Array.from({ length: n }, (_, i) => y(i) - slope * x(i))) }
}
