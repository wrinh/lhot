export type Mark = { at: number; text: string }
export type Tier = { name: string; point: boolean; marks: Mark[] }
// Recognize imported phonetic tiers as well as IPA transcriptions in mixed annotations.
export function isPhonetic(name: string, text: string) {
  return (
    /(?:^|[^a-z])ipa(?:$|[^a-z])|音标|phonetic/i.test(name) ||
    /[\u0250-\u02ff\u1d00-\u1dbf\ua700-\ua71f\u0361ŋθβχⱱ]/u.test(text)
  )
}
export const blank = (name: string, point = false): Tier => ({
  name,
  point,
  marks: point ? [] : [{ at: 0, text: '' }],
})
export function demo(): Tier[] {
  const times = [0, 0.305, 0.615, 0.87, 1.32, 1.655, 2.065, 2.375, 2.67]
  return [
    ['音节', '蓝', '天', '白', '云', '', '山', '清', '水', '秀'],
    ['IPA', 'lan˧˥', 'tʰjɛn˥', 'paɪ˧˥', 'yn˧˥', '', 'ʂan˥', 'tɕʰiŋ˥', 'ʂweɪ˨˩˦', 'ɕjoʊ˥˩'],
  ].map(([name, ...words]) => ({
    name,
    point: false,
    marks: times.map((at, i) => ({ at, text: words[i] })),
  }))
}
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
export function indexAt(tier: Tier, time: number) {
  const m = tier.marks
  let lo = 0,
    hi = m.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (m[mid].at <= time + 1e-9) lo = mid + 1
    else hi = mid
  }
  const index = lo - 1
  return tier.point && (index < 0 || Math.abs(m[index].at - time) > 0.00001) ? -1 : index
}
export function insert(tier: Tier, at: number, end: number) {
  if (
    at < 0 ||
    at > end ||
    (!tier.point && at === end) ||
    tier.marks.some((m) => Math.abs(m.at - at) < 1e-6)
  )
    return false
  tier.marks.push({ at, text: '' })
  tier.marks.sort((a, b) => a.at - b.at)
  return true
}
export function removeBoundary(tier: Tier, at: number) {
  const i = indexAt(tier, at)
  if (i < (tier.point ? 0 : 1)) return false
  if (!tier.point) tier.marks[i - 1].text += tier.marks[i].text
  tier.marks.splice(i, 1)
  return true
}
export const decodeGrid = (bytes: ArrayBuffer) => {
  const [a, b] = new Uint8Array(bytes)
  return new TextDecoder(
    a === 254 && b === 255 ? 'utf-16be' : a === 255 && b === 254 ? 'utf-16le' : 'utf-8',
  ).decode(bytes)
}
const quote = (s: string) => '"' + s.replaceAll('"', '""') + '"'
export function serialize(tiers: Tier[], duration: number, short = false) {
  const lines = ['File type = "ooTextFile"', 'Object class = "TextGrid"', '']
  const put = (k: string, v: string | number) => lines.push(short ? String(v) : k + ' = ' + v)
  put('xmin', 0)
  put('xmax', duration)
  lines.push(short ? '<exists>' : 'tiers? <exists>')
  put('size', tiers.length)
  if (!short) lines.push('item []:')
  tiers.forEach((tier, i) => {
    const item = tier.point ? 'points' : 'intervals'
    if (!short) lines.push(`    item [${i + 1}]:`)
    put('        class', quote(tier.point ? 'TextTier' : 'IntervalTier'))
    put('        name', quote(tier.name))
    put('        xmin', 0)
    put('        xmax', duration)
    put('        ' + item + ': size', tier.marks.length)
    tier.marks.forEach((m, j) => {
      if (!short) lines.push(`        ${item} [${j + 1}]:`)
      put(tier.point ? '            number' : '            xmin', m.at)
      if (!tier.point) put('            xmax', tier.marks[j + 1]?.at ?? duration)
      put(tier.point ? '            mark' : '            text', quote(m.text))
    })
  })
  return lines.join('\n') + '\n'
}
export function parseGrid(source: string) {
  if (!source.includes('TextGrid')) throw Error('Invalid TextGrid')
  const chrono = /chronological (?:TextGrid )?text file/i.test(source.split('\n')[0])
  const tokens =
    source
      .replace(/"(?:[^"]|"")*"|![^\n]*/g, (m) => (m.startsWith('!') ? '' : m))
      .match(/"(?:[^"]|"")*"|<exists>|(?<!\[)[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?![\d\]])/g) ?? []
  let i = chrono ? 1 : 2
  function number() {
    const v = Number(tokens[i++])
    if (!Number.isFinite(v)) throw Error('Invalid TextGrid number')
    return v
  }
  function str() {
    const v = tokens[i++]
    if (!v?.startsWith('"')) throw Error('Invalid TextGrid string')
    return v.slice(1, -1).replaceAll('""', '"')
  }
  const start = number(),
    duration = number() - start
  if (tokens[i] === '<exists>') i++
  const n = number(),
    tiers: Tier[] = []
  function read(t: Tier) {
    let at = number() - start
    if (!t.point) number()
    if (at < 0 || at > duration || at <= (t.marks.at(-1)?.at ?? -Infinity))
      throw Error('Invalid TextGrid time')
    t.marks.push({ at, text: str() })
  }
  for (let j = 0; j < n; j++) {
    const kind = str()
    if (!['IntervalTier', 'TextTier', 'PointTier'].includes(kind)) throw Error(kind)
    const tier: Tier = { name: str(), point: kind !== 'IntervalTier', marks: [] }
    number()
    number()
    tiers.push(tier)
    if (!chrono) {
      const count = number()
      for (let k = 0; k < count; k++) read(tier)
    }
  }
  if (chrono) while (i < tokens.length) read(tiers[number() - 1])
  for (const t of tiers) if (!t.point && t.marks[0]?.at !== 0) t.marks.unshift({ at: 0, text: '' })
  return { tiers, duration }
}
