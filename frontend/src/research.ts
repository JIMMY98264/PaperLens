import type { HighlightRect, Paper } from './types'
import type { Copy } from './i18n'

export type Evidence = { section_id: string; paragraph_id: string; page: number; text: string }
export type Digest = { tldr: Evidence[]; contributions: Evidence[]; method_points: Evidence[]; key_results: Evidence[]; limitations: Evidence[] }
export type Answer = { answer: string | null; evidence: Evidence[] }
export type Selection = { text: string; context: string; page: number; section_id: string; paragraph_id: string; rects?: HighlightRect[] }
export type ReadingMode = 'pdf' | 'split' | 'reflow'
export type Destination = { mode: ReadingMode; id: string }
export type ProviderIssue = { reason?: string; error?: string; status?: number | null }
export type Translation = ProviderIssue & { available: boolean; target: 'zh' | 'en'; paragraphs: Record<string, string>; missing?: number }
export type TextResult = ProviderIssue & { available: boolean; text: string | null }

export function providerMessage(copy: Copy, info: ProviderIssue) {
  if (info.reason === 'missing_api_key') return copy.annotationApiKey
  if (info.reason === 'timeout') return copy.providerTimeout
  if (info.reason === 'connection') return copy.providerConnection
  if (info.reason === 'invalid_url') return copy.providerInvalidUrl
  if (info.reason === 'invalid_response') return copy.providerInvalidResponse
  return info.error || copy.translationUnavailable
}

const stop = new Set('a an the and or to of in on is are was were what how why which does do did for from this that it with'.split(' '))
function terms(text: string) {
  return (text.normalize('NFKC').toLowerCase().match(/[\u3400-\u9fff]+|[a-z0-9]+/g) || []).flatMap(chunk => {
    if (/^[\u3400-\u9fff]/.test(chunk)) return Array.from({ length: Math.max(1, chunk.length - 1) }, (_, i) => chunk.slice(i, i + 2))
    return stop.has(chunk) ? [] : [chunk]
  })
}

export function localEvidence(paper: Paper, question: string): Evidence[] {
  const query = new Set(terms(question))
  const docs = paper.sections.flatMap(section => section.paragraphs.map(p => {
    const words = terms(section.title + ' ' + p.text)
    const counts = new Map<string, number>()
    words.forEach(word => counts.set(word, (counts.get(word) || 0) + 1))
    return { record: { section_id: section.id, paragraph_id: p.id, page: p.page, text: p.text }, counts, length: words.length }
  }))
  const average = docs.reduce((sum, item) => sum + item.length, 0) / docs.length || 1
  const frequency = new Map(Array.from(query, word => [word, docs.filter(doc => doc.counts.has(word)).length]))
  return docs.map(({ record, length, counts }) => {
    const score = [...query].reduce((sum, word) => {
      const count = counts.get(word) || 0
      const df = frequency.get(word) || 0
      return sum + Math.log1p((docs.length - df + .5) / (df + .5)) * 2.5 * count / (count + 1.5 * (.25 + .75 * length / average))
    }, 0)
    return { record, score }
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map(item => item.record)
}
