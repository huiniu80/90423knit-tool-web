import type { Point } from '../geometry/shape.types'
import type { DrawingDocument, StitchDefinition, StitchMark } from './types'

export interface GridArea { x: number; y: number; width: number; height: number }
export interface EraserSize { width: number; height: number }
export const validEraserSize = (size: EraserSize) => [size.width, size.height].every(n => Number.isInteger(n) && n >= 1 && n <= 64)
export function validGridArea(area: GridArea, bounds: EraserSize): boolean {
  return [area.x, area.y, area.width, area.height].every(Number.isInteger)
    && area.x >= 0 && area.y >= 0 && area.width > 0 && area.height > 0
    && area.x + area.width <= bounds.width && area.y + area.height <= bounds.height
}
export function selectionArea(a: Point, b: Point): GridArea {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x) + 1, height: Math.abs(a.y - b.y) + 1 }
}
export function brushArea(point: Point, size: EraserSize, bounds: EraserSize): GridArea | null {
  const left = point.x - Math.floor((size.width - 1) / 2), bottom = point.y - Math.floor((size.height - 1) / 2)
  const x = Math.max(0, left), y = Math.max(0, bottom)
  const right = Math.min(bounds.width, left + size.width), top = Math.min(bounds.height, bottom + size.height)
  return right > x && top > y ? { x, y, width: right - x, height: top - y } : null
}
/** Fill the grid steps between pointer samples, including fast diagonal motion. */
export function gridLine(a: Point, b: Point): Point[] {
  const distance = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
  return Array.from({ length: distance + 1 }, (_, i) => ({
    x: Math.round(a.x + (b.x - a.x) * (distance ? i / distance : 0)),
    y: Math.round(a.y + (b.y - a.y) * (distance ? i / distance : 0)),
  }))
}

/** Index merged horizontal intervals; large rectangular erasures never enumerate every cell. */
export function eraseMatcher(areas: GridArea[]): (mark: StitchMark, definitions: Map<string, StitchDefinition>) => boolean {
  const rows = new Map<number, [number, number][]>()
  for (const area of areas) {
    for (let y = area.y; y < area.y + area.height; y++) {
      const row = rows.get(y) ?? []
      row.push([area.x, area.x + area.width]); rows.set(y, row)
    }
  }
  for (const [y, row] of rows) {
    row.sort((a, b) => a[0] - b[0])
    const merged: [number, number][] = []
    for (const interval of row) {
      const last = merged.at(-1)
      if (last && last[1] >= interval[0]) last[1] = Math.max(last[1], interval[1])
      else merged.push([...interval])
    }
    rows.set(y, merged)
  }
  return (mark, definitions) => (rows.get(mark.y) ?? []).some(([left, right]) => mark.x < right && mark.x + (definitions.get(mark.stitchId)?.span ?? 1) > left)
}

/** Include covered layers, so the preview explains everything confirmation deletes. */
export function drawingEraseMarks(doc: DrawingDocument): StitchMark[] {
  return [
    ...doc.marks.map(m => ({ ...m, id: `mark:${m.id}` })),
    ...(doc.automaticMarks ?? []).map(m => ({ ...m, id: `automatic:${m.id}` })),
    ...doc.placements.flatMap(p => p.marks.map(m => ({ ...m, id: `placement:${p.id}:${m.id}`, x: m.x + p.x, y: m.y + p.y }))),
  ]
}
export function eraseImpact(source: StitchMark[], areas: GridArea[], definitions: Map<string, StitchDefinition>) {
  const hit = eraseMatcher(areas)
  const marks = source.filter(m => hit(m, definitions))
  const cells = new Set<string>()
  for (const mark of marks) for (let i = 0; i < (definitions.get(mark.stitchId)?.span ?? 1); i++) cells.add(`${mark.x + i},${mark.y}`)
  return { marks, operations: marks.length, cells: cells.size }
}
