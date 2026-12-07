import { selectionRects } from './pdfGeometry'
import type { HighlightRect } from './types'

type CharPos = { node: Text; offset: number }

function bigrams(text: string): Set<string> {
  const cleaned = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const out = new Set<string>()
  if (cleaned.length < 2) {
    if (cleaned) out.add(cleaned)
    return out
  }
  for (let i = 0; i < cleaned.length - 1; i++) {
    out.add(cleaned.slice(i, i + 2))
  }
  return out
}

function collectLayerText(layer: HTMLElement): { text: string; map: CharPos[] } {
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
  let text = ''
  const map: CharPos[] = []
  let current = walker.nextNode()
  while (current) {
    const node = current as Text
    const value = node.nodeValue || ''
    for (let i = 0; i < value.length; i++) {
      text += value[i]
      map.push({ node, offset: i })
    }
    current = walker.nextNode()
  }
  return { text, map }
}

function rectsForCharSpan(
  layer: HTMLElement,
  surfaceRect: DOMRect,
  map: CharPos[],
  start: number,
  end: number,
): HighlightRect[] {
  if (start < 0 || end <= start || end > map.length) return []
  const first = map[start]
  const last = map[end - 1]
  if (!first || !last) return []
  const range = document.createRange()
  try {
    range.setStart(first.node, first.offset)
    range.setEnd(last.node, last.offset + 1)
    return selectionRects(range, layer, surfaceRect)
  } catch {
    return []
  }
}

/**
 * Locate the exact normalized highlight rects for a quote/translation inside a
 * rendered PDF.js TextLayer so translated PDF highlights never drift onto blank space.
 */
export function matchTextInPdfLayer(
  layer: HTMLElement,
  surfaceRect: DOMRect,
  needles: string[],
  approxY?: number,
): HighlightRect[] {
  const validNeedles = needles.map(s => (s || '').trim()).filter(s => s.length >= 2)
  if (!validNeedles.length || !surfaceRect.width || !surfaceRect.height) return []

  const { text, map } = collectLayerText(layer)
  if (!text.trim()) return []

  // Build compacted alphanumeric/CJK string with index map back to raw text offsets.
  const compactChars: string[] = []
  const compactToRaw: number[] = []
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (/[\p{L}\p{N}]/u.test(ch)) {
      compactChars.push(ch.toLowerCase())
      compactToRaw.push(i)
    }
  }
  const compactHaystack = compactChars.join('')

  // Pass 1: Direct normalized substring match (exact hit for annotations made on this side or identical translations)
  for (const needle of validNeedles) {
    const compactNeedle = needle.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
    if (compactNeedle.length < 4) continue
    const idx = compactHaystack.indexOf(compactNeedle)
    if (idx !== -1) {
      const rawStart = compactToRaw[idx]
      const rawEnd = compactToRaw[idx + compactNeedle.length - 1] + 1
      const rects = rectsForCharSpan(layer, surfaceRect, map, rawStart, rawEnd)
      if (rects.length) return rects
    }
  }

  // Pass 2: Sentence-level bigram overlap matching (handles slight translation wording differences accurately)
  const sentences: Array<{ start: number; end: number; text: string }> = []
  const boundaryRe = /[^。！？.!?\n]+[。！？.!?]?/g
  for (const m of text.matchAll(boundaryRe)) {
    const raw = m[0]
    const trimmed = raw.trim()
    if (trimmed.length < 6 || m.index === undefined) continue
    const leadSpaces = raw.length - raw.trimStart().length
    const start = m.index + leadSpaces
    const end = start + trimmed.length
    sentences.push({ start, end, text: trimmed })
  }
  if (!sentences.length) return []

  // Build 1-sentence and 2-sentence candidate windows
  const windows: Array<{ start: number; end: number; text: string }> = [...sentences]
  for (let i = 0; i < sentences.length - 1; i++) {
    if (sentences[i + 1].start - sentences[i].end <= 6) {
      windows.push({
        start: sentences[i].start,
        end: sentences[i + 1].end,
        text: sentences[i].text + sentences[i + 1].text,
      })
    }
  }

  let bestScore = 0
  let bestWindow: { start: number; end: number } | null = null

  for (const needle of validNeedles) {
    const needleGrams = bigrams(needle)
    if (needleGrams.size < 3) continue
    for (const win of windows) {
      const winGrams = bigrams(win.text)
      if (winGrams.size < 3) continue
      let shared = 0
      for (const g of needleGrams) {
        if (winGrams.has(g)) shared++
      }
      const recall = shared / needleGrams.size
      const precision = shared / winGrams.size
      const f1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0
      let score = f1
      if (approxY !== undefined && score >= 0.22) {
        const probe = rectsForCharSpan(layer, surfaceRect, map, win.start, Math.min(win.end, win.start + 6))
        if (probe.length) {
          const dist = Math.abs(probe[0].y - approxY)
          score += Math.max(0, 0.12 - dist * 0.25)
        }
      }
      if (score > bestScore) {
        bestScore = score
        bestWindow = win
      }
    }
  }

  if (bestWindow && bestScore >= 0.26) {
    return rectsForCharSpan(layer, surfaceRect, map, bestWindow.start, bestWindow.end)
  }
  return []
}
