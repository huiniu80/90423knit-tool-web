<script setup lang="ts">
import type { EraserSize, GridArea } from '../core/drawing/erasing'
import { validGridArea } from '../core/drawing/erasing'
const props = withDefaults(defineProps<{ area: GridArea; bounds: EraserSize; operations: number; cells: number; actions?: boolean }>(), { actions: true })
const emit = defineEmits<{ change: [area: GridArea]; confirm: []; cancel: [] }>()
function update(key: 'x' | 'y' | 'right' | 'top', event: Event) {
  const input = event.target as HTMLInputElement, value = Number(input.value) - 1
  const old = props.area
  const values = { x: old.x, y: old.y, right: old.x + old.width - 1, top: old.y + old.height - 1, [key]: value }
  const next = { x: values.x, y: values.y, width: values.right - values.x + 1, height: values.top - values.y + 1 }
  if (validGridArea(next, props.bounds)) emit('change', next)
  else input.value = String(({ x: old.x, y: old.y, right: old.x + old.width - 1, top: old.y + old.height - 1 })[key] + 1)
}
</script>
<template>
  <section class="erase-range-controls" aria-label="框选擦除预览">
    <strong>框选擦除 · 待确认</strong>
    <p role="status">{{ area.width }} 针格 × {{ area.height }} 行；将删除 {{ operations }} 个完整操作，涉及 {{ cells }} 格。</p>
    <div class="drawing-fields">
      <label>起始针格<input type="number" min="1" :max="bounds.width" :value="area.x + 1" @change="update('x', $event)" /></label>
      <label>结束针格<input type="number" min="1" :max="bounds.width" :value="area.x + area.width" @change="update('right', $event)" /></label>
      <label>起始行<input type="number" min="1" :max="bounds.height" :value="area.y + 1" @change="update('y', $event)" /></label>
      <label>结束行<input type="number" min="1" :max="bounds.height" :value="area.y + area.height" @change="update('top', $event)" /></label>
    </div>
    <p>红色标出实际删除的完整动作，包括跨出框选范围的部分。</p>
    <p v-if="!operations">范围内没有可删除的针法。轮廓内的默认下针不会被挖成孔洞。</p>
    <div v-if="actions" class="drawing-buttons"><button type="button" class="danger" :disabled="!operations" @click="emit('confirm')">确认擦除</button><button type="button" @click="emit('cancel')">取消擦除</button></div>
  </section>
</template>
