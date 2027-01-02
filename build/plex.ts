import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import subsetFont from 'subset-font'

const plex = 'node_modules/@ibm/plex-sans-sc'
const weights = [
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'SemiBold'],
] as const

function interfaceText() {
  const chars = new Set<string>()
  for (const file of readdirSync('src', { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || !/\.(svelte|ts)$/.test(file.name)) continue
    const source = readFileSync(join(file.parentPath, file.name), 'utf8')
    for (const ch of source.match(/[\p{Script=Han}\u3000-\u303f\uff01-\uff60]/gu) ?? []) chars.add(ch)
  }
  return [...chars].sort().join('')
}

export function subtractRange(rangeList: string, excluded: Set<number>) {
  const out: string[] = []
  for (const part of rangeList.split(',')) {
    const token = part.trim()
    if (!token) continue
    const match = token.match(/^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i)
    if (!match) {
      out.push(token)
      continue
    }
    const start = parseInt(match[1], 16)
    const end = match[2] ? parseInt(match[2], 16) : start
    let runStart = -1
    for (let cp = start; cp <= end; cp++) {
      if (!excluded.has(cp)) {
        if (runStart === -1) runStart = cp
      } else if (runStart !== -1) {
        out.push(
          runStart === cp - 1
            ? 'U+' + runStart.toString(16)
            : 'U+' + runStart.toString(16) + '-' + (cp - 1).toString(16),
        )
        runStart = -1
      }
    }
    if (runStart !== -1) {
      out.push(
        runStart === end
          ? 'U+' + runStart.toString(16)
          : 'U+' + runStart.toString(16) + '-' + end.toString(16),
      )
    }
  }
  return out.join(',')
}

export async function generatePlex() {
  const text = interfaceText()
  const corePoints = new Set([...text].map((ch) => ch.codePointAt(0)!))
  const ranges = [...text].map((ch) => 'U+' + ch.codePointAt(0)!.toString(16)).join(',')
  const css = readFileSync(`${plex}/css/ibm-plex-sans-sc-all.css`, 'utf8')
  const coreRules: string[] = []
  const fallbackRules: string[] = []
  mkdirSync('.vite', { recursive: true })

  for (const [weight, style] of weights) {
    const name = `IBMPlexSansSC-${style}`
    const face = (url: string, range: string) =>
      `@font-face{font-family:"IBM Plex Sans SC";font-weight:${weight};font-display:swap;src:url("${url}") format("woff2");unicode-range:${range}}`

    // Keep IBM's small on-demand split ranges for user-entered text, disjoint from core UI glyphs.
    const start = fallbackRules.length
    for (const block of css.split('@font-face')) {
      if (!block.includes(`/${name}-`)) continue
      const file = block.match(/url\("\.\.\/(fonts\/split\/[^"]+\.woff2)"\)/)?.[1]
      const range = block.match(/unicode-range:\s*([^;]+)/)?.[1]
      if (!file || !range) continue
      const remaining = subtractRange(range, corePoints)
      if (remaining) fallbackRules.push(face(`../${plex}/${file}`, remaining))
    }
    if (start === fallbackRules.length) throw new Error(`Missing split font ranges for ${name}`)

    const source = readFileSync(`${plex}/fonts/complete/woff2/hinted/${name}.woff2`)
    const core = await subsetFont(source, text, { targetFormat: 'woff2' })
    writeFileSync(`.vite/${weight}-core.woff2`, core)
    coreRules.push(face(`./${weight}-core.woff2`, ranges))
  }
  writeFileSync('.vite/sc-core.css', coreRules.join('\n'))
  writeFileSync('.vite/sc-fallback.css', fallbackRules.join('\n'))
}
