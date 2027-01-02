import { defaultWaveRatio } from './timeline'

export function pref(key: string) {
  try {
    return localStorage.getItem('lhot:' + key)
  } catch {
    return null
  }
}
export function save(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem('lhot:' + key)
    else localStorage.setItem('lhot:' + key, value)
  } catch {}
}
const sys = matchMedia('(prefers-color-scheme: dark)')
type Density = 'standard' | 'compact'
const readDensity = (): Density => (pref('density') === 'compact' ? 'compact' : 'standard')
function readWaveRatio() {
  const value = Number(pref('wave-ratio'))
  return value > 0 && value < 1 ? value : defaultWaveRatio
}
export const ui = $state({
  updateReady: false,
  waveRatio: readWaveRatio(),
  density: readDensity(),
  zh: pref('locale') ? pref('locale') === 'zh-CN' : navigator.languages.some((v) => v.startsWith('zh')),
  scheme: pref('color-scheme'),
  systemDark: sys.matches,
})
export const t = (zh: string, en: string) => (ui.zh ? zh : en)
export const dark = () => (ui.scheme ? ui.scheme === 'dark' : ui.systemDark)
export function pitchLabel(unit: string) {
  if (unit === 'SPN') return t('科学音高记号', 'Scientific pitch notation')
  if (unit === 'cent') return t('音分（相对A4）', 'Cents from A4')
  if (unit === 'MIDI') return t('MIDI音高', 'MIDI note number')
  return unit
}
export function setDensity(value: Density) {
  ui.density = value
  save('density', value)
}
export function theme(v: string | null) {
  ui.scheme = v
  document.querySelector<HTMLMetaElement>('meta[name=color-scheme]')!.content = v || 'light dark'
  save('color-scheme', v)
}
export function toggleTheme() {
  theme(dark() ? 'light' : 'dark')
}
sys.onchange = () => (ui.systemDark = sys.matches)
window.addEventListener('storage', (e) => {
  if (e.key === 'lhot:wave-ratio' || !e.key) ui.waveRatio = readWaveRatio()
  if (e.key === 'lhot:density' || !e.key) ui.density = readDensity()
  if (e.key === 'lhot:color-scheme' || !e.key) theme(pref('color-scheme'))
  if (e.key === 'lhot:locale') ui.zh = e.newValue === 'zh-CN'
})
const formats = new Map<string, Intl.NumberFormat>()
export function fmt(v: number | null | undefined, d = 2, group = false) {
  if (v == null || !Number.isFinite(v)) return '—'
  const lang = t('zh-CN', 'en'),
    key = lang + d + group
  if (!formats.has(key))
    formats.set(
      key,
      new Intl.NumberFormat(lang, {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
        useGrouping: group,
      }),
    )
  return formats.get(key)!.format(v)
}
export const labels = {
  file: ['文件', 'File'],
  analysis: ['分析', 'Analysis'],
  annotate: ['标注', 'Annotate'],
  manip: ['操纵', 'Manipulate'],
  query: ['查询', 'Query'],
  view: ['视图', 'View'],
  newProject: ['新建工程', 'New project'],
  vowels: ['元音空间图', 'Vowel space'],
  play: ['播放', 'Play'],
  pause: ['暂停', 'Pause'],
  open: ['导入文件', 'Import files'],
  record: ['录音', 'Record'],
  live: ['实时分析', 'Live analysis'],
  settings: ['偏好设置', 'Preferences'],
  export: ['导出', 'Export'],
  archive: ['保存工程', 'Save project'],
  close: ['关闭', 'Close'],
  remove: ['删除', 'Delete'],
  rename: ['重命名', 'Rename'],
  sample: ['载入合成示例', 'Load synthesized sample'],
  voice: ['嗓音质量报告', 'Voice report'],
  path: ['共振峰路径', 'FormantPath'],
  slice: ['频谱切片', 'Spectral slice'],
  ltas: ['长时平均谱', 'LTAS'],
  cep: ['倒谱与CPPS', 'Cepstrum & CPPS'],
  tone: ['声调格局', 'Tone contours'],
  batch: ['音段批量统计', 'TextGrid batch'],
  mfcc: ['MFCC', 'MFCC'],
  dtw: ['动态时间规整', 'DTW alignment'],
  psola: ['韵律操纵', 'Manipulation'],
  gender: ['说话人变换', 'Change gender'],
  auto: ['自动切分', 'Automatic segmentation'],
  tiers: ['管理标注层', 'Manage tiers'],
  insert: ['插入边界或点', 'Insert boundary or point'],
  merge: ['删除边界或点', 'Remove boundary or point'],
  snap: ['吸附至过零点', 'Snap to zero crossings'],
  undo: ['撤销', 'Undo'],
  redo: ['重做', 'Redo'],
  ipa: ['国际音标', 'IPA palette'],
  source: ['TextGrid源码', 'TextGrid source'],
  pitch: ['基频', 'Pitch'],
  formants: ['共振峰', 'Formants'],
  intensity: ['音强', 'Intensity'],
  harmonicity: ['谐噪比', 'Harmonicity'],
  pulses: ['声门脉冲', 'Pulses'],
  spectrogram: ['语谱图', 'Spectrogram'],
  wave: ['波形', 'Waveform'],
  parameters: ['分析参数', 'Analysis settings'],
  history: ['查询历史', 'Query history'],
  measure: ['查询选区', 'Measure selection'],
  data: ['轨迹数据', 'Track data'],
  objects: ['对象', 'Objects'],
  inspector: ['检查器', 'Inspector'],
  layers: ['图层', 'Layers'],
  all: ['全览', 'All'],
  zoomIn: ['放大', 'Zoom in'],
  zoomOut: ['缩小', 'Zoom out'],
  sel: ['缩放至选区', 'Zoom to selection'],
  back: ['回退', 'Back'],
  lock: ['同步时间轴', 'Sync timelines'],
  edit: ['查看与编辑', 'View & edit'],
  newGrid: ['新建TextGrid', 'New TextGrid'],
  publish: ['提取分析对象', 'Extract object'],
  mel: ['Mel语谱图', 'Mel spectrogram'],
  bark: ['Bark语谱图', 'Bark spectrogram'],
  power: ['功率倒谱图', 'Power cepstrogram'],
  joint: ['联合查看与编辑', 'View & edit together'],
} satisfies Record<string, [string, string]>
export type Key = keyof typeof labels
export const tr = (key: Key) => t(...labels[key])
let ended = -Infinity
window.addEventListener('compositionend', () => (ended = performance.now()), true)
export const composing = (e: KeyboardEvent) =>
  e.isComposing || e.keyCode === 229 || performance.now() - ended < 50
