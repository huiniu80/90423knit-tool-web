<script setup lang="ts">
import { validEraserSize } from '../core/drawing/erasing'
import type { EraserSize } from '../core/drawing/erasing'
const props = defineProps<{ size: EraserSize }>()
const emit = defineEmits<{ change: [size: EraserSize] }>()
function update(axis: 'width' | 'height', event: Event) {
  const input = event.target as HTMLInputElement
  const size = { ...props.size, [axis]: Number(input.value) }
  if (validEraserSize(size)) emit('change', size)
  else input.value = String(props.size[axis])
}
</script>
<template>
  <fieldset class="eraser-settings">
    <legend>橡皮范围 · {{ size.width }} 针格 × {{ size.height }} 行</legend>
    <div class="eraser-presets"><button v-for="n in [1, 3, 5, 9]" :key="n" type="button" :aria-pressed="size.width === n && size.height === n" :class="{ active: size.width === n && size.height === n }" @click="emit('change', { width: n, height: n })">{{ n }} × {{ n }}</button></div>
    <div class="drawing-fields"><label>宽（针格）<input type="number" min="1" max="64" :value="size.width" @change="update('width', $event)" /></label><label>高（行）<input type="number" min="1" max="64" :value="size.height" @change="update('height', $event)" /></label></div>
    <small>1 × 1 精细擦除；调大后可连续擦除。触及跨针符号会删除整个动作。</small>
  </fieldset>
</template>
