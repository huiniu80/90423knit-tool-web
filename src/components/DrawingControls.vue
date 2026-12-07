<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useEditorStore } from '../stores/editor'
import { calculateDrawing } from '../core/drawing/calculation'
import { intersects } from '../core/drawing/drawing'
import type { DrawingTool } from '../core/drawing/types'
import StitchSymbol from './StitchSymbol.vue'
import EraserSettings from './EraserSettings.vue'
import EraseRangeControls from './EraseRangeControls.vue'
import { CONTOUR_DISPLAY_NOTE } from '../core/drawing/contourDisplay'
const emit = defineEmits<{ library: []; preview: [] }>()
const store = useEditorStore(), showRows = ref(false), previewRef = ref<HTMLElement | null>(null)
const calculation = computed(() => calculateDrawing(store.drawing, store.shapePlans, store.gauge, store.fabricGrid))
const replacements = computed(() => {
  const p = store.placementPreview
  return p ? store.drawingDisplayMarks.filter(old => p.marks.some(m => intersects(old, { ...m, x: m.x + p.x, y: m.y + p.y }, store.drawingDefinitions))).length : 0
})
const hasPreview = computed(() => Boolean(store.contourPreview || store.placementPreview || store.erasePreview))
watch(hasPreview, async visible => {
  if (!visible) return
  emit('preview')
  await nextTick()
  previewRef.value?.scrollIntoView({ block: 'start' })
})
function tool(id: DrawingTool) { store.cancelDrawingPreview(); store.drawingTool = id; store.activeTool = 'stitch' }
function position(axis: 'x' | 'y', e: Event) { const n = Number((e.target as HTMLInputElement).value); if (store.placementPreview && Number.isInteger(n) && n >= 1) store.placementPreview[axis] = n - 1 }
</script>
<template>
  <section class="drawing-controls" aria-label="绘图工具">
    <div class="drawing-section">
      <h2>绘图工具</h2>
      <button class="current-stitch" type="button" @click="emit('library')"><StitchSymbol :definition="store.drawingDefinitions.get(store.activeStitchId)!" /><span>针法库 · {{ store.drawingDefinitions.get(store.activeStitchId)?.name }}</span></button>
      <div class="drawing-tool-grid">
        <button v-for="item in [{ id: 'paint', name: '填针法' }, { id: 'erase', name: '橡皮擦' }, { id: 'erase-area', name: '框选擦除' }, { id: 'sample', name: '框选成小样' }]" :key="item.id" type="button" :aria-pressed="store.activeTool === 'stitch' && store.drawingTool === item.id" :class="{ active: store.activeTool === 'stitch' && store.drawingTool === item.id }" @click="tool(item.id as DrawingTool)">{{ item.name }}</button>
        <button type="button" @click="store.requestDrawingContours()">{{ store.drawing.generatedShapeIds.length ? '更新轮廓' : '生成轮廓' }}</button>
      </div>
      <EraserSettings v-if="store.activeTool === 'stitch' && store.drawingTool === 'erase'" :size="store.eraserSize" @change="store.setEraserSize" />
      <p v-if="store.activeTool === 'stitch' && store.drawingTool === 'erase-area'">拖出矩形后先预览，确认才擦除。轮廓内恢复默认下针。</p>
      <div v-if="store.drawingContourDisplays.length || store.drawingPreviewDisplays.length" class="contour-display-controls">
        <button type="button" :aria-pressed="store.showDrawingEdges" @click="store.showDrawingEdges = !store.showDrawingEdges">{{ store.showDrawingEdges ? '隐藏实际针格边缘' : '查看实际针格边缘' }}</button>
        <p v-if="[...store.drawingContourDisplays, ...store.drawingPreviewDisplays].some(c => c.fallback)" role="status">部分边缘距离过近或形状复杂，保留实际边缘。可点“查看实际针格边缘”检查。</p>
      </div>
    </div>
    <div v-if="hasPreview" ref="previewRef" class="drawing-section drawing-pending">
      <div v-if="store.contourPreview && store.contourCandidate" class="drawing-preview-banner" role="status"><strong>生成轮廓 · 待确认</strong><span>沿填充生成 {{ store.contourCandidate.loops.length }} 个轮廓，内部补 {{ store.contourCandidate.automatic.length }} 针下针；保留手绘路径。</span><button type="button" @click="store.generateDrawingContours()">确认生成／更新轮廓</button><button type="button" @click="store.clearDrawingContours()">取消</button></div>
      <div v-if="store.placementPreview" class="drawing-preview-banner" role="status"><strong>放置预览 · {{ store.placementPreview.name }}</strong><span>红框为替换位置：{{ replacements }} 个完整操作。点击或拖动针格定位。</span><div class="drawing-fields"><label>起始针格<input type="number" min="1" :value="store.placementPreview.x + 1" @change="position('x', $event)" /></label><label>起始行<input type="number" min="1" :value="store.placementPreview.y + 1" @change="position('y', $event)" /></label></div><button type="button" @click="store.confirmPlacement()">{{ replacements ? '确认覆盖并放置' : '确认放置' }}</button><button type="button" @click="store.cancelDrawingPreview()">取消预览</button></div>
      <EraseRangeControls v-if="store.erasePreview" :area="store.erasePreview" :bounds="{ width: store.fabricGrid.columnCount, height: store.fabricGrid.rowCount }" :operations="store.drawingEraseImpact.operations" :cells="store.drawingEraseImpact.cells" @change="store.setErasePreview" @confirm="store.confirmErasePreview" @cancel="store.cancelErasePreview" />
    </div>
    <slot name="library" />
    <details class="drawing-section drawing-help"><summary>读法与说明 · {{ store.drawing.convention === 'appearance' ? '正面外观' : '实际操作' }}</summary>
      <label class="convention-label">图符读法<select :value="store.drawing.convention ?? ''" @change="store.setDrawingConvention(($event.target as HTMLSelectElement).value as 'appearance' | 'operation')"><option disabled value="">请选择正反面表达方式</option><option value="appearance">正面外观</option><option value="operation">实际操作</option></select></label>
      <p v-if="store.drawing.convention === 'appearance'">图符表示织物正面外观：平针各行画下针，正面织下针、反面织上针。逐行表显示实际操作。</p>
      <p v-else>图符表示每行实际执行的针法。</p>
      <p>鼠标、笔或单指点按／拖动填格，双指平移缩放。先画轮廓时，内部默认下针，可逐格修改；先填针法时，填好后点“生成轮廓”。</p>
      <p>{{ CONTOUR_DISPLAY_NOTE }}</p>
    </details>
    <div class="drawing-section">
      <h2>针数核对</h2>
      <slot name="messages" />
      <details v-if="calculation.issues.length" class="drawing-issues"><summary>需要核对 {{ calculation.issues.length }} 项</summary><p v-for="issue in calculation.issues" :key="issue">{{ issue }}</p></details>
      <button type="button" :aria-expanded="showRows" @click="showRows = !showRows">{{ showRows ? '收起针数核对' : '查看逐行针数' }}</button>
      <div v-if="showRows" class="drawing-row-check"><p>每行先处理边缘变化，再执行针法。花样内部变化只计一次；图解格宽与实际产出针数分别显示。{{ store.drawing.convention === 'appearance' ? '片织从下往上，奇数行右往左、偶数行左往右；反面行上下针互换。其他动作须结合各针法说明。' : '片织从下往上，奇数行右往左、偶数行左往右，符号直接表示动作。' }}</p><p>表格可左右滑动查看全部列。</p><article v-for="piece in calculation.pieces" :key="piece.id"><h3>{{ piece.name }}</h3><div class="drawing-table-scroll" tabindex="0" :aria-label="piece.name + '逐行针数，可横向滚动'"><table><thead><tr><th>编织行（画布行）</th><th>图解格</th><th>消耗</th><th>产出</th><th>内部增减</th><th>边缘增减／起针</th><th>针法及核对</th></tr></thead><tbody><tr v-for="row in piece.rows" :key="row.row"><td>{{ row.row }}（{{ row.canvasRow }}）</td><td>{{ row.cells }}</td><td>{{ row.input }}</td><td>{{ row.output }}</td><td>{{ row.internalDelta }}</td><td>{{ row.edgeDelta }}</td><td>{{ row.actions.join('；') || '下针' }} {{ row.error }}</td></tr></tbody></table></div></article></div>
    </div>
    <div class="drawing-section"><h2>导出</h2><slot name="export" /></div>
  </section>
</template>
