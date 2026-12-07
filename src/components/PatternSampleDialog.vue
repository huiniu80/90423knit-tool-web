<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useEditorStore } from '../stores/editor'
import type { PatternSample, StitchMark } from '../core/drawing/types'
import type { Point } from '../core/geometry/shape.types'
import type { GridArea, EraserSize } from '../core/drawing/erasing'
import { brushArea, eraseImpact, eraseMatcher, gridLine, selectionArea } from '../core/drawing/erasing'
import { replaceMarks, uid } from '../core/drawing/drawing'
import { drawStitch } from '../core/drawing/stitches'
import StitchSymbol from './StitchSymbol.vue'
import EraserSettings from './EraserSettings.vue'
import EraseRangeControls from './EraseRangeControls.vue'
const props = defineProps<{ source?: PatternSample; placementId?: string }>()
const emit = defineEmits<{ close: [] }>()
const store = useEditorStore()
const name = ref(props.source?.name ?? '我的花样小样')
const width = ref(props.source?.width ?? 8), height = ref(props.source?.height ?? 8)
const copy = (items: StitchMark[]): StitchMark[] => JSON.parse(JSON.stringify(items))
const marks = ref<StitchMark[]>(copy(props.source?.marks ?? []))
const canvas = ref<HTMLCanvasElement | null>(null), dialog = ref<HTMLElement | null>(null), scroll = ref<HTMLElement | null>(null)
const tool = ref<'paint' | 'erase' | 'erase-area'>('paint'), showColors = ref(false)
const history = ref<StitchMark[][]>([])
const erasePreview = ref<GridArea | null>(null), cursor = ref<Point | null>(null)
const stroke = ref<{ pointerId: number; pointerType: string; tool: typeof tool.value; stitchId: string; size: EraserSize; start: Point; last: Point; areas: GridArea[]; backup: StitchMark[] } | null>(null)
const touches = new Map<number, Point>()
let viewOnly = false, gesture: { center: Point; left: number; top: number } | null = null
const viewportStyle = ref<Record<string, string>>({})
const bounds = computed(() => ({ width: width.value, height: height.value }))
const impact = computed(() => eraseImpact(marks.value, erasePreview.value ? [erasePreview.value] : [], store.drawingDefinitions))
const error = computed(() => !name.value.trim() ? '请填写花样名称。' : !Number.isInteger(width.value) || !Number.isInteger(height.value) || width.value < 1 || width.value > 64 || height.value < 1 || height.value > 64 ? '小样宽高为 1–64 格。' : marks.value.some(m => m.x + store.drawingDefinitions.get(m.stitchId)!.span > width.value || m.y >= height.value) ? '缩小会截断已有针法，请先擦除超出范围的完整针法。' : '')
function setTool(value: typeof tool.value) { cancelStroke(); tool.value = value; erasePreview.value = null; cursor.value = null }
function cancelStroke() { if (stroke.value) marks.value = stroke.value.backup; stroke.value = null; cursor.value = null }
function render() {
  const c = canvas.value; if (!c) return
  const w = Math.min(64, Math.max(1, width.value || 1)), h = Math.min(64, Math.max(1, height.value || 1))
  c.width = w * 48; c.height = h * 48
  const ctx = c.getContext('2d')!; ctx.fillStyle = '#fffdf8'; ctx.fillRect(0, 0, c.width, c.height)
  const active = stroke.value
  const rect = active?.tool === 'erase-area' ? selectionArea(active.start, active.last) : erasePreview.value
  const footprint = tool.value === 'erase' && cursor.value ? brushArea(cursor.value, active?.size ?? store.eraserSize, { width: w, height: h }) : null
  const areas = active?.tool === 'erase' ? active.areas : rect ? [rect] : footprint ? [footprint] : []
  const hit = eraseMatcher(areas)
  for (const m of marks.value) {
    if (active?.tool === 'erase' && hit(m, store.drawingDefinitions)) continue
    const def = store.drawingDefinitions.get(m.stitchId)!
    drawStitch(ctx, def, m.x * 48, (h - m.y - 1) * 48, def.span * 48, 48)
  }
  ctx.strokeStyle = '#c9c2b7'; ctx.lineWidth = 1
  ctx.beginPath(); for (let x = 0; x <= w; x++) { ctx.moveTo(x * 48, 0); ctx.lineTo(x * 48, h * 48) } for (let y = 0; y <= h; y++) { ctx.moveTo(0, y * 48); ctx.lineTo(w * 48, y * 48) } ctx.stroke()
  if (rect || footprint) {
    ctx.fillStyle = 'rgba(178,70,49,.2)'
    for (const m of eraseImpact(marks.value, areas, store.drawingDefinitions).marks) ctx.fillRect(m.x * 48, (h - m.y - 1) * 48, store.drawingDefinitions.get(m.stitchId)!.span * 48, 48)
    const area = rect ?? footprint!
    ctx.strokeStyle = '#b24631'; ctx.lineWidth = 2; ctx.setLineDash(rect ? [6, 3] : [])
    ctx.strokeRect(area.x * 48, (h - area.y - area.height) * 48, area.width * 48, area.height * 48)
  }
}
function point(event: PointerEvent): Point {
  const rect = canvas.value!.getBoundingClientRect()
  return { x: Math.max(0, Math.min(width.value - 1, Math.floor((event.clientX - rect.left) / 48))), y: Math.max(0, Math.min(height.value - 1, height.value - 1 - Math.floor((event.clientY - rect.top) / 48))) }
}
function apply(event: PointerEvent) {
  const active = stroke.value; if (!active) return
  const p = point(event); cursor.value = p
  if (active.tool !== 'erase-area') for (const cell of gridLine(active.last, p)) {
    if (active.tool === 'erase') { const area = brushArea(cell, active.size, bounds.value); if (area) active.areas.push(area) }
    else {
      const def = store.drawingDefinitions.get(active.stitchId)!
      if (cell.x + def.span <= width.value) marks.value = replaceMarks(marks.value, [{ id: uid(), ...cell, stitchId: active.stitchId }], store.drawingDefinitions)
    }
  }
  active.last = p; render()
}
function touchCenter() { const p = [...touches.values()]; return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 } }
function down(event: PointerEvent) {
  if (error.value || (event.pointerType === 'mouse' && event.button !== 0)) return
  if (event.pointerType === 'touch' && stroke.value?.pointerType === 'pen') return
  event.preventDefault()
  if (event.pointerType === 'pen' && stroke.value?.pointerType === 'touch') { cancelStroke(); viewOnly = touches.size > 0; gesture = null }
  if (event.pointerType === 'touch') {
    try { (event.currentTarget as Element).setPointerCapture(event.pointerId) } catch { /* Lost capture ends the view gesture safely. */ }
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (touches.size >= 2) {
      cancelStroke(); viewOnly = true
      gesture = { center: touchCenter(), left: scroll.value!.scrollLeft, top: scroll.value!.scrollTop }
      render(); return
    }
    if (viewOnly) return
  }
  if (stroke.value) return
  erasePreview.value = null
  const p = point(event)
  stroke.value = { pointerId: event.pointerId, pointerType: event.pointerType, tool: tool.value, stitchId: store.activeStitchId, size: { ...store.eraserSize }, start: p, last: p, areas: [], backup: copy(marks.value) }
  try { (event.currentTarget as Element).setPointerCapture(event.pointerId) } catch { /* Cancellation rolls back this stroke. */ }
  apply(event)
}
function move(event: PointerEvent) {
  if (event.pointerType === 'touch' && touches.has(event.pointerId)) {
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (gesture && touches.size >= 2) {
      const center = touchCenter(); scroll.value!.scrollLeft = gesture.left + gesture.center.x - center.x; scroll.value!.scrollTop = gesture.top + gesture.center.y - center.y; return
    }
    if (viewOnly) return
  }
  if (stroke.value?.pointerId === event.pointerId) apply(event)
  else if (!stroke.value && event.pointerType === 'mouse') { cursor.value = point(event); render() }
}
function end(event: PointerEvent) {
  touches.delete(event.pointerId)
  if (!touches.size) { gesture = null; viewOnly = false }
  const active = stroke.value; if (!active || active.pointerId !== event.pointerId) return
  if (event.type !== 'pointerup') { cancelStroke(); render(); return }
  apply(event)
  if (active.tool === 'erase-area') erasePreview.value = selectionArea(active.start, active.last)
  else {
    if (active.tool === 'erase') { const hit = eraseMatcher(active.areas); marks.value = marks.value.filter(m => !hit(m, store.drawingDefinitions)) }
    if (JSON.stringify(marks.value) !== JSON.stringify(active.backup)) history.value.push(active.backup)
  }
  stroke.value = null; render()
}
function confirmErase() {
  if (!erasePreview.value || !impact.value.operations) return
  const hit = eraseMatcher([erasePreview.value])
  history.value.push(copy(marks.value)); marks.value = marks.value.filter(m => !hit(m, store.drawingDefinitions)); erasePreview.value = null
}
function undo() { cancelStroke(); erasePreview.value = null; if (history.value.length) marks.value = history.value.pop()! }
function save() {
  if (error.value || stroke.value || erasePreview.value) return
  const sample: PatternSample = { id: props.source?.id ?? uid(), name: name.value.trim(), width: width.value, height: height.value, marks: copy(marks.value) }
  if (props.placementId) store.startPlacement(sample, props.placementId); else store.saveSample(sample)
  emit('close')
}
function resizeViewport() {
  const viewport = window.visualViewport
  viewportStyle.value = { left: (viewport?.offsetLeft ?? 0) + 'px', top: (viewport?.offsetTop ?? 0) + 'px', width: (viewport?.width ?? window.innerWidth) + 'px', height: (viewport?.height ?? window.innerHeight) + 'px' }
}
function keyboard(event: KeyboardEvent) {
  event.stopPropagation()
  if (event.key === 'Escape') { event.preventDefault(); emit('close'); return }
  if (event.key !== 'Tab') return
  const elements = [...dialog.value!.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select, [tabindex="0"]')]
  const first = elements[0], last = elements.at(-1)
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
}
let previousInert = false, appRoot: HTMLElement | null = null, previousFocus: HTMLElement | null = null
watch([marks, erasePreview, () => store.eraserSize, () => store.activeStitchId], () => nextTick(render), { deep: true })
watch([width, height, () => store.drawing.definitions], () => { cancelStroke(); erasePreview.value = null; nextTick(render) }, { deep: true })
watch([() => store.drawing, () => store.gaugeInput, () => store.fabric, () => store.shapes], () => { cancelStroke(); erasePreview.value = null; nextTick(render) }, { deep: true })
watch(() => store.projectOpenRevision, () => emit('close'))
onMounted(() => {
  appRoot = document.getElementById('app'); previousInert = appRoot?.inert ?? false; previousFocus = document.activeElement as HTMLElement
  if (appRoot) appRoot.inert = true
  resizeViewport(); window.visualViewport?.addEventListener('resize', resizeViewport); window.visualViewport?.addEventListener('scroll', resizeViewport); window.addEventListener('resize', resizeViewport)
  nextTick(() => { dialog.value?.querySelector<HTMLElement>('button')?.focus(); render() })
})
onBeforeUnmount(() => {
  if (appRoot) appRoot.inert = previousInert
  window.visualViewport?.removeEventListener('resize', resizeViewport); window.visualViewport?.removeEventListener('scroll', resizeViewport); window.removeEventListener('resize', resizeViewport)
  if (previousFocus?.isConnected && !previousFocus.closest('[inert]')) previousFocus.focus({ preventScroll: true })
})
</script>
<template>
  <Teleport to="body">
    <div class="drawing-modal-backdrop sample-modal-backdrop" :style="viewportStyle" @click.self="emit('close')">
      <section ref="dialog" class="drawing-modal wide sample-modal-layout" role="dialog" aria-modal="true" aria-label="编辑花样小样" @keydown="keyboard">
        <header><h2>{{ placementId ? '编辑花样副本' : '绘制花样小样' }}</h2><button type="button" @click="emit('close')">取消</button></header>
        <div class="sample-modal-body">
          <label>名称<input v-model="name" maxlength="80" /></label>
          <div class="drawing-fields"><label>宽（针格）<input v-model.number="width" type="number" min="1" max="64" /></label><label>高（行）<input v-model.number="height" type="number" min="1" max="64" /></label></div>
          <p>原点在左下角；空白为透明。花样小样不会改变编织密度。</p>
          <div class="drawing-buttons"><StitchSymbol :definition="store.drawingDefinitions.get(store.activeStitchId)!" /><button type="button" @click="showColors = !showColors">选择针法：{{ store.drawingDefinitions.get(store.activeStitchId)?.name }}</button><button type="button" :class="{ active: tool === 'paint' }" @click="setTool('paint')">填针法</button><button type="button" :class="{ active: tool === 'erase' }" @click="setTool('erase')">橡皮擦</button><button type="button" :class="{ active: tool === 'erase-area' }" @click="setTool('erase-area')">框选擦除</button><button type="button" :disabled="!history.length" @click="undo">撤销</button></div>
          <EraserSettings v-if="tool === 'erase'" :size="store.eraserSize" @change="store.setEraserSize" />
          <p v-if="tool === 'erase-area'">拖出矩形后先预览，确认才擦除。触及跨针动作会整段删除。</p>
          <div v-if="showColors" class="stitch-library-grid"><button v-for="d in store.drawingDefinitions.values()" :key="d.id" type="button" @click="store.activeStitchId = d.id; setTool('paint'); showColors = false"><StitchSymbol :definition="d" /><span>{{ d.name }}</span></button></div>
          <div ref="scroll" class="sample-scroll" tabindex="0" aria-label="小样针格，可左右和上下滚动"><canvas ref="canvas" aria-label="花样小样针格" @pointerdown="down" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end" @pointerleave="cursor = null; render()" /></div>
          <EraseRangeControls v-if="erasePreview" :area="erasePreview" :bounds="bounds" :operations="impact.operations" :cells="impact.cells" :actions="false" @change="erasePreview = $event" />
        </div>
        <footer class="sample-modal-footer">
          <p role="status">{{ error || (erasePreview ? '框选仅为预览，请确认擦除或取消。' : '已填写 ' + marks.length + ' 个操作；确认后保存。') }}</p>
          <div v-if="erasePreview" class="drawing-buttons"><button type="button" class="danger" :disabled="!impact.operations" @click="confirmErase">确认擦除 · {{ impact.operations }} 个操作</button><button type="button" @click="erasePreview = null">取消擦除</button></div>
          <button v-else type="button" class="primary" :disabled="!!error || !!stroke" @click="save">{{ placementId ? '预览副本修改' : '确认保存小样' }}</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
<style scoped>
.sample-scroll { max-height: 45vh; overflow: auto; padding: 8px; margin-top: 12px; border: 1px solid #d5cdbf; }
canvas { display: block; touch-action: none; }
</style>
