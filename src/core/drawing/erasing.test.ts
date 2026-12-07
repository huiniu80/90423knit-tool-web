import { describe, expect, it } from 'vitest'
import { brushArea, drawingEraseMarks, eraseImpact, eraseMatcher, gridLine, selectionArea, validEraserSize, validGridArea } from './erasing'
import { emptyDrawing } from './types'
import { stitchMap } from './stitches'
import type { StitchMark } from './types'

const definitions = stitchMap()
const mark = (x: number, y: number, stitchId = 'knit'): StitchMark => ({ id: `${x}:${y}`, x, y, stitchId })
describe('范围擦除的针格与完整动作', () => {
  it('1格精细、奇偶中心与四边截限只由针格决定', () => {
    const bounds = { width: 20, height: 10 }
    expect(brushArea({ x: 5, y: 5 }, { width: 1, height: 1 }, bounds)).toEqual({ x: 5, y: 5, width: 1, height: 1 })
    expect(brushArea({ x: 5, y: 5 }, { width: 4, height: 2 }, bounds)).toEqual({ x: 4, y: 5, width: 4, height: 2 })
    expect(brushArea({ x: 0, y: 0 }, { width: 5, height: 3 }, bounds)).toEqual({ x: 0, y: 0, width: 3, height: 2 })
    expect(brushArea({ x: 19, y: 9 }, { width: 5, height: 3 }, bounds)).toEqual({ x: 17, y: 8, width: 3, height: 2 })
    expect(brushArea({ x: 40, y: 40 }, { width: 1, height: 1 }, bounds)).toBeNull()
  })
  it('矩形从任何方向包含两个角，单格有效', () => {
    for (const [a, b] of [[{ x: 2, y: 3 }, { x: 6, y: 8 }], [{ x: 6, y: 3 }, { x: 2, y: 8 }], [{ x: 6, y: 8 }, { x: 2, y: 3 }]]) {
      expect(selectionArea(a, b)).toEqual({ x: 2, y: 3, width: 5, height: 6 })
    }
    expect(selectionArea({ x: 1, y: 1 }, { x: 1, y: 1 })).toEqual({ x: 1, y: 1, width: 1, height: 1 })
  })
  it('快速斜向拖动没有跳过格子，来回走同一位置仍保持连续', () => {
    const points = gridLine({ x: 1, y: 1 }, { x: 12, y: 5 })
    expect(points).toHaveLength(12)
    for (let i = 1; i < points.length; i++) expect(Math.max(Math.abs(points[i].x - points[i - 1].x), Math.abs(points[i].y - points[i - 1].y))).toBe(1)
    expect(gridLine({ x: 12, y: 5 }, { x: 1, y: 1 })).toEqual([...points].reverse())
  })
  it('擦到麻花最后一格也删除整个动作，并报告范围外格子', () => {
    const source = [mark(1, 3, 'cable-4-l'), mark(5, 3), mark(4, 4)]
    const result = eraseImpact(source, [{ x: 4, y: 3, width: 1, height: 1 }], definitions)
    expect(result.marks).toEqual([source[0]])
    expect(result.operations).toBe(1); expect(result.cells).toBe(4)
  })
  it('多个橡皮足迹重叠只统计一次动作，间隔格子不被误擦', () => {
    const hit = eraseMatcher([{ x: 0, y: 0, width: 3, height: 2 }, { x: 2, y: 0, width: 3, height: 1 }, { x: 8, y: 0, width: 1, height: 1 }])
    expect(hit(mark(3, 0), definitions)).toBe(true)
    expect(hit(mark(3, 1), definitions)).toBe(false)
    expect(hit(mark(6, 0), definitions)).toBe(false)
    expect(eraseImpact([mark(2, 0)], [{ x: 1, y: 0, width: 2, height: 1 }, { x: 2, y: 0, width: 2, height: 1 }], definitions).operations).toBe(1)
  })
  it('预览包含被副本遮住的源动作，各层动作与针格数分开', () => {
    const doc = emptyDrawing()
    doc.marks = [mark(2, 2)]
    doc.automaticMarks = [mark(2, 2)]
    doc.placements = [{ id: 'copy', name: '副本', width: 2, height: 1, x: 2, y: 2, marks: [mark(0, 0)] }]
    const source = drawingEraseMarks(doc)
    expect(new Set(source.map(m => m.id)).size).toBe(3)
    const result = eraseImpact(source, [{ x: 2, y: 2, width: 1, height: 1 }], definitions)
    expect(result.operations).toBe(3); expect(result.cells).toBe(1)
    expect(doc.placements[0].marks[0].x).toBe(0)
  })
  it('大范围不受橡皮64格上限限制，非法坐标及小数不能成为候选', () => {
    expect(validGridArea({ x: 0, y: 0, width: 2000, height: 3000 }, { width: 2000, height: 3000 })).toBe(true)
    expect(validGridArea({ x: 1, y: 0, width: 2000, height: 1 }, { width: 2000, height: 3000 })).toBe(false)
    expect(validGridArea({ x: 0, y: 0, width: 1.5, height: 1 }, { width: 20, height: 20 })).toBe(false)
    expect(validEraserSize({ width: 64, height: 1 })).toBe(true)
    expect(validEraserSize({ width: 65, height: 1 })).toBe(false)
    const hit = eraseMatcher([{ x: 0, y: 0, width: 2000, height: 3000 }])
    expect(hit(mark(1999, 2999), definitions)).toBe(true)
    expect(hit(mark(0, 3000), definitions)).toBe(false)
  })
})
