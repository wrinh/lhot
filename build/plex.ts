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

export async function generatePlex() {
  const text = interfaceText()
  const ranges = [...text].map((ch) => 'U+' + ch.codePointAt(0)!.toString(16)).join(',')
  const css = readFileSync(`${plex}/css/ibm-plex-sans-sc-all.css`, 'utf8')
  const rules: string[] = []
  mkdirSync('.vite', { recursive: true })

  for (const [weight, style] of weights) {
    const name = `IBMPlexSansSC-${style}`
    const face = (url: string, range: string) =>
      `@font-face{font-family:"IBM Plex Sans SC";font-weight:${weight};font-display:swap;src:url("${url}") format("woff2");unicode-range:${range}}`

    // Retain IBM's small, on-demand ranges for text entered by the user.
    const start = rules.length
    for (const block of css.split('@font-face')) {
      if (!block.includes(`/${name}-`)) continue
      const file = block.match(/url\("\.\.\/(fonts\/split\/[^"]+\.woff2)"\)/)?.[1]
      const range = block.match(/unicode-range:\s*([^;]+)/)?.[1]
      if (file && range) rules.push(face(`../${plex}/${file}`, range))
    }
    if (start === rules.length) throw new Error(`Missing split font ranges for ${name}`)

    // Later @font-face rules win for overlapping code points.
    const source = readFileSync(`${plex}/fonts/complete/woff2/hinted/${name}.woff2`)
    const core = await subsetFont(source, text, { targetFormat: 'woff2' })
    writeFileSync(`.vite/${weight}-core.woff2`, core)
    rules.push(face(`./${weight}-core.woff2`, ranges))
  }
  writeFileSync('.vite/sc.css', rules.join('\n'))
}
