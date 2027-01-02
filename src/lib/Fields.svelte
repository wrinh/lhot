<script lang="ts">
  import { t, ui } from './locale.svelte'
  let {
    values,
    options = {},
    exclude = [],
  }: { values: Record<string, any>; options?: Record<string, string[]>; exclude?: string[] } = $props()
  const uid = $props.id()
  let errors = $state<Record<string, string>>({})
  function syncValidity(k: string, el: HTMLInputElement) {
    errors[k] = el.matches(':user-invalid') ? el.validationMessage : ''
  }
  const names: Record<string, string> = {
    pitchFloor: '基频下限',
    pitchCeiling: '基频上限',
    method: '算法',
    timeStep: '时间步长',
    maxCandidates: '最大候选数',
    veryAccurate: '高精度',
    attenuationAtTop: '上限衰减',
    voicingThreshold: '浊音阈值',
    silenceThreshold: '静音阈值',
    octaveCost: '倍频代价',
    octaveJumpCost: '倍频跳转代价',
    voicedUnvoicedCost: '清浊转换代价',
    maxNumFormants: '共振峰数',
    maxFormantFreq: '共振峰上限',
    windowLength: '窗长',
    preEmphasisFrom: '预加重起点',
    track: '平滑追踪',
    numTracks: '追踪数',
    minPitch: '最低基频',
    subtractMean: '减去均值',
    maximumFrequency: '最高频率',
    maxTimeColumns: '最大时间列数',
    range: '动态范围',
    white: 'Praat固定白底',
    energy: '能量加权音强',
    filtered: '滤波自相关',
    mode: '模式',
    scale: '基频标尺',
    palette: '色盘',
    fitMethod: '拟合方式',
    lineType: '回归线类型',
    tiltLineQuefrencyMin: '拟合下限',
    tiltLineQuefrencyMax: '拟合上限',
    timeAveragingWindow: '时间平滑窗',
    quefrencyAveragingWindow: '倒频率平滑窗',
    thresholdDb: '静音阈值',
    minSilence: '最短静音',
    minSounding: '最短有声',
    silentLabel: '静音标签',
    soundingLabel: '有声标签',
    tierName: '标注层名称',
    skipEmpty: '跳过空标签',
    energyIntensity: '能量加权音强',
    useFormantTracking: '共振峰追踪',
    trajectoryPoints: '采样比例',
    bandwidth: '带宽',
    fmin: '最低频率',
    fmax: '最高频率',
    lowHz: '基频下界',
    highHz: '基频上界',
    count: '归一化点数',
    radius: '规整窗半径',
    dimensions: '维度',
    numberOfCoefficients: '系数阶数',
    formantShiftRatio: '共振峰迁移比率',
    pitchMedian: '新基频中位数',
    pitchRangeFactor: '基频范围系数',
    durationFactor: '时长系数',
    seed: '随机种子',
    middleCeiling: '中心上限',
    stepSize: '步长',
    steps: '单侧步数',
    coefficients: '拟合阶数',
    stressWeight: '应力权重',
    intensityStepDb: '音强调制步长',
    pathMode: '寻优模式',
    pitchScale: '基频比例',
    pitchShiftSemitones: '半音平移',
  }
  function unit(k: string) {
    if (
      /^(pitchFloor|pitchCeiling|maxFormantFreq|preEmphasisFrom|minPitch|maximumFrequency|bandwidth|fmin|fmax|lowHz|highHz|pitchMedian|middleCeiling|refF\d)$/.test(
        k,
      )
    )
      return ' (Hz)'
    if (
      /^(timeStep|windowLength|minSilence|minSounding|tiltLineQuefrencyM\w+|timeAveragingWindow|quefrencyAveragingWindow)$/.test(
        k,
      )
    )
      return ' (s)'
    if (/Db$|^range$/.test(k)) return ' (dB)'
    return ''
  }
  function change(k: string, value: string) {
    values[k] = value
    if (k === 'method' && 'pitchFloor' in values)
      Object.assign(
        values,
        value === 'filtered_ac'
          ? {
              pitchFloor: 50,
              pitchCeiling: 800,
              voicingThreshold: 0.5,
              silenceThreshold: 0.09,
              octaveCost: 0.055,
            }
          : {
              pitchFloor: 75,
              pitchCeiling: 600,
              voicingThreshold: 0.45,
              silenceThreshold: 0.03,
              octaveCost: 0.01,
            },
      )
  }
</script>

<div class="grid fields">
  {#each Object.keys(values).filter((k) => !exclude.includes(k)) as k}
    <label>
      <span>
        {t(
          names[k] ?? k,
          k === 'white'
            ? 'White Praat background'
            : k.replace(/[A-Z]/g, (m) => ' ' + m.toLowerCase()).replace(/^./, (m) => m.toUpperCase()),
        )}{unit(k)}
      </span>
      {#if options[k]}<select value={values[k]} onchange={(e) => change(k, e.currentTarget.value)}>
          {#each options[k] as value}<option {value}>{value}</option>{/each}
        </select>
      {:else if typeof values[k] === 'boolean'}<input
          type="checkbox"
          {...{ switch: '' } as Record<string, string>}
          bind:checked={values[k]}
        />
      {:else if typeof values[k] === 'number' || values[k] == null}<input
          type="number"
          step="any"
          required
          aria-invalid={errors[k] ? 'true' : 'false'}
          aria-describedby={errors[k] ? `${uid}-${k}-err` : undefined}
          bind:value={values[k]}
          onblur={(e) => syncValidity(k, e.currentTarget)}
          onchange={(e) => syncValidity(k, e.currentTarget)}
          oninput={(e) => {
            if (errors[k]) syncValidity(k, e.currentTarget)
          }}
          oninvalid={(e) => syncValidity(k, e.currentTarget)}
        />
        {#if errors[k]}<small id={`${uid}-${k}-err`} class="field-error">{errors[k]}</small>{/if}
      {:else}<input type="text" bind:value={values[k]} />{/if}
      {#if ui.zh && names[k]}<small lang="en">{k}</small>{/if}
    </label>
  {/each}
</div>
