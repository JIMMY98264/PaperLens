import type { Copy } from './i18n'
import type { Annotation, AnnotationDraft } from './types'

export const tags = ['key', 'method', 'question', 'translation'] as const
export const colors = ['amber', 'sky', 'emerald', 'rose'] as const

export function annotationLabels(copy: Copy) {
  return {
    tags: { key: copy.tagKey, method: copy.tagMethod, question: copy.tagQuestion, translation: copy.tagTranslation },
    colors: { amber: copy.colorAmber, sky: copy.colorSky, emerald: copy.colorEmerald, rose: copy.colorRose },
  }
}

export function newAnnotation(page: number, initial: Partial<AnnotationDraft> = {}): AnnotationDraft {
  return { page, section_id: '', paragraph_id: '', quote: '', translation: '', comment: '', tag: 'key', color: 'amber', kind: 'text', rects: [], ...initial }
}

export function annotationMarkdown(items: Annotation[], copy: Copy, pageLabel: (page: number) => string) {
  if (!items.length) return ''
  const labels = annotationLabels(copy).tags
  const cards = items.map(item => [
    '### ' + (item.kind === 'area' ? copy.areaAnnotation : labels[item.tag]) + ' · ' + pageLabel(item.page),
    item.quote.trim() && item.quote.split(/\r?\n/).map(line => '> ' + line).join('\n'),
    item.translation.trim() && '**' + copy.annotationTranslation + '**\n\n' + item.translation,
    item.comment.trim() && '**' + copy.annotationComment + '**\n\n' + item.comment,
  ].filter(Boolean).join('\n\n'))
  return '\n\n## ' + copy.annotationsTranslations + '\n\n' + cards.join('\n\n')
}
