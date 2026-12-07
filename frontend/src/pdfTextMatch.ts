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

function hasCjk(text: string): boolean {
  return /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text)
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
 * Split text into sentences WITHOUT breaking on decimal numbers (4.1, 6.2) or abbreviations (et al., Fig.).
 */
function splitSentences(text: string): Array<{ start: number; end: number; text: string }> {
  const out: Array<{ start: number; end: number; text: string }> = []
  let sentStart = 0
  const push = (rawEnd: number) => {
    const segment = text.slice(sentStart, rawEnd)
    const trimmed = segment.trim()
    if (trimmed.length >= 4) {
      const lead = segment.length - segment.trimStart().length
      const s = sentStart + lead
      out.push({ start: s, end: s + trimmed.length, text: trimmed })
    }
    sentStart = rawEnd
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\n' || ch === '。' || ch === '！' || ch === '？') {
      push(i + 1)
      continue
    }
    if (ch === '.' || ch === '!' || ch === '?') {
      const prev = i > 0 ? text[i - 1] : ''
      const next = i + 1 < text.length ? text[i + 1] : ''
      // Do NOT split decimal numbers like 4.1 or 6.2
      if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue
      // Only split ASCII punctuation if followed by whitespace or end of string
      if (next && !/\s/.test(next)) continue
      const tail = text.slice(Math.max(0, i - 6), i + 1).toLowerCase()
      if (/(?:\bal\.|\bfig\.|\beq\.|\bsec\.|\bno\.|\bvs\.|\be\.g\.|\bi\.e\.)$/.test(tail)) continue
      push(i + 1)
    }
  }
  if (sentStart < text.length) push(text.length)
  return out
}

/**
 * Locate exact normalized highlight rects for a quote/translation inside a rendered PDF.js TextLayer.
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

  // Pass 1: Direct normalized substring match (exact hit for annotations created on this side or identical translations)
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

  // Pass 2: Same-script sentence bigram overlap matching (e.g., Chinese translation vs Chinese PDF)
  const layerIsCjk = hasCjk(text)
  const sameScriptNeedles = validNeedles.filter(n => (layerIsCjk ? hasCjk(n) : !hasCjk(n)))
  if (!sameScriptNeedles.length) return []

  const sentences = splitSentences(text)
  if (!sentences.length) return []

  const windows: Array<{ start: number; end: number; text: string }> = [...sentences]
  for (let i = 0; i < sentences.length - 1; i++) {
    if (sentences[i + 1].start - sentences[i].end <= 8) {
      windows.push({
        start: sentences[i].start,
        end: sentences[i + 1].end,
        text: sentences[i].text + ' ' + sentences[i + 1].text,
      })
    }
  }

  let bestScore = 0
  let bestWindow: { start: number; end: number } | null = null

  for (const needle of sameScriptNeedles) {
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
      if (approxY !== undefined && score >= 0.24) {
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

  if (bestWindow && bestScore >= 0.28) {
    return rectsForCharSpan(layer, surfaceRect, map, bestWindow.start, bestWindow.end)
  }
  return []
}
