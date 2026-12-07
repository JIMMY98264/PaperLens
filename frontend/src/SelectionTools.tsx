import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Copy as CopyIcon, Languages, Save, X } from 'lucide-react'
import { annotationLabels, colors, newAnnotation } from './annotation'
import { selectionRects } from './pdfGeometry'
import type { Copy } from './i18n'
import type { Selection } from './research'
import type { AnnotationColor, AnnotationDraft, Paper } from './types'

type Target = Selection & { left: number; top: number; bottom: number }
export type SelectionAction = 'explain'

function parent(node: Node) {
  return node instanceof Element ? node : node.parentElement
}

export default function SelectionTools({ viewport, copy, perform, save, translate, paper, areaMode }: {
  viewport: RefObject<HTMLDivElement | null>; copy: Copy; perform: (action: SelectionAction, target: Selection) => Promise<string | null>
  save: (draft: AnnotationDraft) => Promise<void>; translate: (text: string, context?: string) => Promise<string>
  paper: Paper; areaMode: boolean
}) {
  const [target, setTarget] = useState<Target | null>(null)
  const [result, setResult] = useState<{ text: string; translation: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const popover = useRef<HTMLDivElement>(null)
  const signature = useRef('')
  const { colors: colorLabels } = annotationLabels(copy)

  function dismiss() {
    signature.current = ''
    setTarget(null)
    setResult(null)
    const selection = window.getSelection()
    if (selection?.anchorNode && viewport.current?.contains(selection.anchorNode)) selection.removeAllRanges()
  }

  useEffect(() => {
    if (areaMode) {
      dismiss()
      return
    }
    const container = viewport.current
    if (!container) return
    let dragging = false
    let frame = 0
    function read() {
      if (dragging || !container) return
      const selected = window.getSelection()
      if (!selected?.rangeCount || selected.isCollapsed) {
        if (!popover.current?.contains(document.activeElement)) setTarget(null)
        return
      }
      const range = selected.getRangeAt(0)
      if (popover.current?.contains(range.startContainer)) return
      if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
        setTarget(null)
        return
      }
      const start = parent(range.startContainer)
      const end = parent(range.endContainer)
      const layer = start?.closest<HTMLElement>('[data-pdf-text-layer]')
      const surface = layer?.closest<HTMLElement>('.pdf-surface')
      const paragraph = start?.closest<HTMLElement>('p[data-page]')
      const text = selected.toString().trim()
      if (!text || !paragraph && (!surface || !layer) || layer && end?.closest('[data-pdf-text-layer]') !== layer) {
        setTarget(null)
        return
      }
      const box = range.getBoundingClientRect()
      const root = container.getBoundingClientRect()
      if (box.bottom < root.top || box.top > root.bottom) {
        setTarget(null)
        return
      }
      const page = Number(layer?.dataset.pdfTextLayer || paragraph?.dataset.page)
      const rects = surface && layer ? selectionRects(range, layer, surface.getBoundingClientRect()) : undefined
      if (layer && !rects?.length) return
      const normalize = (value: string) => value.replace(/\s+/g, ' ').trim()
      const match = layer && paper.sections.flatMap(section => section.paragraphs.map(item => ({ section, item })))
        .find(({ item }) => item.page === page && normalize(item.text).includes(normalize(text)))
      const identity = page + '/' + text
      if (signature.current !== identity) {
        signature.current = identity
        setResult(null)
      }
      setTarget({
        left: box.left + box.width / 2, top: box.top - 8, bottom: box.bottom + 8, text, page, rects,
        context: (paragraph?.textContent || (match ? match.item.text : start?.closest('span')?.textContent) || text).slice(0, 10000),
        section_id: paragraph?.closest<HTMLElement>('[data-reading-section]')?.id || (match ? match.section.id : ''),
        paragraph_id: paragraph?.closest<HTMLElement>('.paragraph-group')?.id || (match ? match.item.id : ''),
      })
    }
    function pointerDown() { dragging = true }
    function pointerUp() {
      dragging = false
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(read)
    }
    function outside(event: PointerEvent) {
      if (!container?.contains(event.target as Node) && !popover.current?.contains(event.target as Node)) dismiss()
    }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') dismiss() }
    document.addEventListener('pointerdown', outside)
    container.addEventListener('pointerdown', pointerDown)
    window.addEventListener('pointerup', pointerUp)
    window.addEventListener('pointercancel', pointerUp)
    document.addEventListener('selectionchange', read)
    window.addEventListener('keydown', escape)
    container.addEventListener('scroll', read, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', outside)
      container.removeEventListener('pointerdown', pointerDown)
      window.removeEventListener('pointerup', pointerUp)
      window.removeEventListener('pointercancel', pointerUp)
      document.removeEventListener('selectionchange', read)
      window.removeEventListener('keydown', escape)
      container.removeEventListener('scroll', read)
    }
  }, [viewport, paper.sections, areaMode])

  if (!target) return null

  async function run(action: 'save' | 'translate' | 'explain' | 'copy', color: AnnotationColor = 'amber', translation = '') {
    if (!target || busy) return
    const identity = signature.current
    setBusy(true)
    try {
      if (action === 'copy') {
        await navigator.clipboard.writeText(target.text)
        if (signature.current === identity) dismiss()
      } else if (action === 'save') {
        if (target.text.length > 4000 || (target.rects?.length || 0) > 300) throw new Error(copy.annotationQuoteTooLong)
        await save(newAnnotation(target.page, { quote: target.text, section_id: target.section_id,
          paragraph_id: target.paragraph_id, rects: target.rects || [], color, translation, tag: translation ? 'translation' : 'key' }))
        if (signature.current === identity) dismiss()
      } else if (action === 'translate') {
        const text = await translate(target.text, target.context)
        if (signature.current === identity) setResult({ text, translation: true })
      } else {
        const message = await perform('explain', target)
        if (signature.current === identity) {
          if (message) setResult({ text: message, translation: false })
          else dismiss()
        }
      }
    } catch (failure) {
      if (signature.current === identity) setResult({ text: failure instanceof Error && action !== 'copy' ? failure.message
        : action === 'copy' ? copy.clipboardFailed : copy.annotationFailed, translation: false })
    } finally {
      setBusy(false)
    }
  }

  const room = Math.min(182, window.innerWidth / 2 - 8)
  const left = Math.max(room + 6, Math.min(window.innerWidth - room - 6, target.left))
  const below = target.top < (result ? 245 : 52)
  return createPortal(<div ref={popover} className={'selection-tools pdf-selection-bubble' + (below ? ' below' : '')}
    style={{ left, top: below ? target.bottom : target.top }}
    onPointerDown={event => { if ((event.target as Element).closest('button')) event.preventDefault() }}>
    <div className="selection-buttons" role="toolbar" aria-label={copy.selectionActions}>
      <div className="selection-colors" role="group" aria-label={copy.annotationColor}>
        {colors.map(color => <button className="annotation-swatch" type="button" key={color} data-ink={color}
          title={colorLabels[color]} aria-label={colorLabels[color]} disabled={busy} onClick={() => void run('save', color)} />)}
      </div>
      <button className="selection-icon" type="button" title={copy.enToZh} aria-label={copy.enToZh}
        disabled={busy} onClick={() => void run('translate')}><Languages size={15} /></button>
      <button className="selection-icon" type="button" title={copy.explain} aria-label={copy.explain}
        disabled={busy} onClick={() => void run('explain')}><BookOpen size={15} /></button>
      <button className="selection-icon" type="button" title={copy.copySelection} aria-label={copy.copySelection}
        disabled={busy} onClick={() => void run('copy')}><CopyIcon size={15} /></button>
    </div>
    {(busy || result) && <div className="selection-translation-card">
      <p role="status">{busy ? copy.researchWorking : result?.text}</p>
      {result?.translation && !busy && <button className="button primary small" type="button"
        onClick={() => void run('save', 'emerald', result.text)}><Save size={13} />{copy.saveToAnnotation}</button>}
      <button type="button" className="selection-icon close-selection-result" aria-label={copy.close} onClick={dismiss}><X size={14} /></button>
    </div>}
  </div>, document.body)
}
