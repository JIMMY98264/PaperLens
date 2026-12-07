import type { HighlightRect } from './types'

export function normalizedRect(page: DOMRect, left: number, top: number, right: number, bottom: number): HighlightRect {
  const unit = (value: number) => Math.max(0, Math.min(1, value))
  const x = unit((left - page.left) / page.width)
  const y = unit((top - page.top) / page.height)
  return { x, y, w: unit((right - page.left) / page.width) - x, h: unit((bottom - page.top) / page.height) - y }
}

export function selectionRects(selection: Range, layer: HTMLElement, page: DOMRect) {
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
  const result: HighlightRect[] = []
  const subrange = document.createRange()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!selection.intersectsNode(node)) continue
    subrange.selectNodeContents(node)
    if (node === selection.startContainer) subrange.setStart(node, selection.startOffset)
    if (node === selection.endContainer) subrange.setEnd(node, selection.endOffset)
    for (const box of subrange.getClientRects()) {
      const next = normalizedRect(page, box.left, box.top, box.right, box.bottom)
      if (next.w < .0005 || next.h < .001) continue
      const previous = result.at(-1)
      if (previous && Math.abs(previous.y - next.y) < .003 && Math.abs(previous.h - next.h) < .005
        && next.x >= previous.x && next.x <= previous.x + previous.w + .005) {
        previous.w = Math.max(previous.w, next.x + next.w - previous.x)
      } else {
        result.push(next)
      }
    }
  }
  return result
}

export function rectStyle(rect: HighlightRect) {
  return { left: rect.x * 100 + '%', top: rect.y * 100 + '%', width: rect.w * 100 + '%', height: rect.h * 100 + '%' }
}
