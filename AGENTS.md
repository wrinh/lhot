# Lhot开发指南

本文件适用于整个仓库。用户操作、数据导入规则和运行环境见[README.md](README.md)。

## 开发与检查

- 在仓库根目录使用Bun。首次安装运行 `bun install --frozen-lockfile`，启动开发服务器运行 `bun run dev`。
- 调整依赖时通过Bun更新 `package.json` 和 `bun.lock`，一起提交。不要混入其他包管理器的锁文件。
- 改动业务逻辑后运行 `bun run check` 和 `bun run test`。涉及打包、资源路径、Worker或离线逻辑时，再运行 `bun run build` 和 `bun run preview` 验证生产版本。
- 测试使用 `bun:test`。把可独立验证的算法、格式转换和边界条件放在 `tests/`，尽量使用小型合成数据。浏览器人工验证和单元测试分别记录。
- 代码沿用TypeScript、两空格缩进、单引号、无行尾分号。需要格式化时对变更文件运行 `bunx prettier --plugin prettier-plugin-svelte --single-quote --no-semi --print-width 105 --write <文件>`。

## 代码入口

| 文件 | 职责 |
| --- | --- |
| `index.html`、`src/main.ts` | 首帧主题、Wasm特性检查、挂载应用、生产环境注册Service Worker |
| `src/App.svelte`、`src/app.css` | 顶栏、菜单、快捷键、分栏和全局样式令牌 |
| `src/lib/workspace.svelte.ts` | 对象、标签、选区、视口、播放、撤销和重做 |
| `src/lib/decode.ts`、`audio.ts`、`grid.ts`、`storage.ts` | 声道和采样率、WAV编码、TextGrid、IndexedDB与工程归档 |
| `src/lib/engine.ts`、`pcm.ts`、`pcm.worker.ts`、`trend.ts` | ngan线程池、长音频分块、波形峰值、选区统计和倒谱趋势线 |
| `src/lib/resolution.ts`、`engine.ts` | 按视口规划局部语谱分析和时间偏移，保留全段测量轨迹 |
| `src/lib/Pane.svelte`、`Inspector.svelte`、`SpectrumPreview.svelte` | 两侧面板折叠与高度、播放跟随读数和频谱切片 |
| `src/lib/pitch.ts` | 音高标尺、科学音高记号与数值换算 |
| `src/lib/VowelSpace.svelte`、`VowelPreview.svelte`、`vowels.ts` | F1–F2元音空间、区间汇总和数据导出 |
| `src/lib/plotColors.ts`、`colormaps.ts`、`formants.ts` | 语谱图色表、按底色选择轨迹与描边、共振峰配色 |
| `src/lib/Editor.svelte`、`canvas.ts`、`Inspector.svelte` | 画布交互、图层、标注和同步测量 |
| `src/lib/timeline.ts` | 波形与语谱图分隔位置、滚轮缩放和平移、行内编辑框边界 |
| `src/lib/live.ts`、`LiveView.svelte`、`LivePlot.svelte` | 实时流接入、采集生命周期、最近5秒的声学轨迹及截取 |
| `src/lib/formants.ts`、`FormantSwitches.svelte` | F1至F5的配色和独立显示开关 |
| `src/lib/Reports.svelte`、`Manipulate.svelte`、`RecordView.svelte` | 分析报告和批处理、共振峰路径及重合成、麦克风采集 |
| `src/lib/locale.svelte.ts` | 中英文词条、数字格式化、主题偏好、输入法事件保护 |
| `vite.config.ts`、`src/sw.js` | 构建输出、资源清单、离线缓存版本与清理 |
| `build/plex.ts` | 从源码提取界面用字，生成中文字体子集和同源分片样式 |

## 需要保持的行为

### 音频与标注

- 录音、导入文件、声学数据和标注在浏览器本地处理。避免在日志、遥测、截图、测试夹具和提交中暴露真实语料。仓库示例为 `public/mandarin.wav`。
- 内部时间统一用秒，频率用Hz。保留计算精度，只在展示时格式化。未定义的基频或指标保留为空值，计算均值时排除缺测帧。
- 保持解码前的采样率探测。不要把设备默认AudioContext的采样率当成文件原始采样率。修改声道处理时同时验证左右声道和同名TextGrid配对。
- 区间层由有序起点组成，首个起点为0，最后一个区间以音频时长结束。点层可以为空。标注变更通过工作区的 `edit` 事务提交，拖拽结束时合并成一次撤销操作。
- 修改持久化结构时同时检查IndexedDB恢复、`.lhot` 导出和重新导入。归档第1版包含 `lhot.json` 和按文档ID命名的 `.f32` 文件。导入时重新映射ID，避免覆盖已打开的对象。

### 界面与性能

- **浏览器支持基线**：因声学引擎依赖WasmGC与`wasm:js-string`，支持基线为`Chrome / Edge 130+`、`Firefox 134+`、`Safari 18.4+`。可直接采用该基线全量支持的现代Web特性（如`light-dark()`、`@starting-style`、`font-size-adjust`、Popover、`:user-invalid`）；仅对基线中部分引擎尚未实现的特性（如`<input type="checkbox" switch>`、`dialog[closedby]`、`position-area`）保留按需条件回退或渐进增强。
- 使用Svelte 5 Runes。将大块PCM、分析矩阵和缓存保留在普通对象或 `$state.raw` 引用中，避免深层响应式代理。
- 重计算交给ngan线程池或专用Worker。切换音频或参数后，取消旧分块任务并防止过期结果写回当前视图。长音频沿用线性功率聚合和 `retainChunks: false`。
- 保持栅格、轨迹、交互三层画布对齐。播放和指针移动只更新交互层。修改缩放时同时检查标注、播放范围和图片导出的坐标。
- 检查器跟随播放时只读取播放位置，不改写选区和查询统计。切换音高显示单位时保留原始Hz值，避免重跑声学分析。
- 共振峰开关只过滤显示与图片导出。保留检查器读数和数据表，避免因切换图层重新计算声学数据。实时分析只保留滑动窗口，停止、取消或关闭时释放媒体轨道、AudioContext和Worklet。测试使用合成音频。
- 保留Ark UI，使用Lhot语义令牌。面板层级参考Salt，紧凑布局参考Halo。标准与紧凑密度独立于明暗主题，调整尺寸后验证四种组合。新增控件提供中英文名称、键盘操作和可见焦点。普通数值采用等宽数字特性，等宽字体只用于源码。不要在中文与西文之间手工插空格。
- 音标使用Charis SIL。标注层、编辑框和图片导出复用 `isPhonetic`。调整字体时同时检查IPA面板、组合附加符号与离线SVG、PNG导出。
- 字体从npm依赖构建，保留许可证。不要提交字体二进制文件、生成的CSS或引入外部字体服务。修改字体后检查三个核心子集和所有备用分片均由本站提供，且离线预缓存只包含核心中文子集。
- 快捷键应避开表单、模态框和输入法组合阶段，复用 `composing(event)`。修改语言、主题或布局后检查两种语言、浅色与深色，以及窄屏抽屉。

## 回归检查

1. 用合成示例选择“白”，检查波形、语谱图和标注层的边界，试听选区并按 `Q` 查询。检查无声帧、短选区和全段视图。
2. 插入边界，输入中文或IPA，撤销、重做并刷新。导出Long与Short TextGrid，重新导入并核对层、时间和文本。
3. 修改分析参数后快速切换标签，确认旧任务不覆盖新音频。涉及批处理时检查取消和多文件配对。
4. 修改离线功能后，用生产预览等待Service Worker激活，断网刷新并再次运行分析。开发环境和生产预览的站点存储相互独立。

## 发布

When interacting with Cloudflare, use the cf CLI unless the project has a Wrangler configuration file.

- 生产站点为[https://lhot.kkn.moe](https://lhot.kkn.moe)，Cloudflare Pages项目为 `lhot`，推送到 `main` 会自动发布。当前项目没有Wrangler配置。
- 仅在收到发布请求时操作远端。先通过 `cf auth whoami` 核对账户，使用 `cf cli search` 和对应命令的 `--help` 确认当前CLI支持的参数。支持预览的写操作先用 `--dry-run` 核对目标。
- 发布范围为构建生成的 `dist/`。不要提交依赖、构建产物、凭据、个人工程或真实录音。生产资源使用站点根路径，保留Wasm、Worker、字体和 `sw.js`。
- 发布后检查自定义域名的HTTPS响应、静态资源和示例分析。仓库推送成功与生产站点可用分别核实。
