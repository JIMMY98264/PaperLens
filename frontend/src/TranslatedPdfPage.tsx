import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Languages, RefreshCw, Settings } from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import PdfLayers, { pdfEngine } from './PdfLayers'
import { normalizedRect, rectStyle } from './pdfGeometry'
import { matchTextInPdfLayer } from './pdfTextMatch'
import type { Copy, Lang } from './i18n'
import { staticDemo } from './types'
import type { Annotation, HighlightRect, IdeaHighlight } from './types'

type IndexedIdea = { item: IdeaHighlight; index: number }

const quoteTranslationCache = new Map<string, string>()

export default memo(function TranslatedPdfPage({
  paperId,
  page,
  targetLang,
  targetLangLabel,
  size,
  ready,
  loading,
  error,
  version,
  autoTranslate,
  copy,
  lang,
  annotations,
  ideas,
  activeAnnotation,
  activeIdea,
  areaMode,
  openAnnotation,
  openIdea,
  saveArea,
  translateQuote,
  onTranslate,
  openSettings,
}: {
  paperId: string
  page: number
  targetLang: string
  targetLangLabel: string
  size: [number, number]
  ready: boolean
  loading: boolean
  error: string
  version: number
  autoTranslate: boolean
  copy: Copy
  lang: Lang
  annotations: Annotation[]
  ideas?: IndexedIdea[]
  activeAnnotation: string
  activeIdea: number | null
  areaMode: boolean
  openAnnotation: (id: string) => void
  openIdea: (index: number) => void
  saveArea: (page: number, rect: HighlightRect) => void
  translateQuote?: (quote: string) => Promise<string>
  onTranslate: (force?: boolean) => void
  openSettings: () => void
}) {
  const [visible, setVisible] = useState(false)
  const [source, setSource] = useState<PDFDocumentProxy | null>(null)
  const [renderError, setRenderError] = useState(false)
  const [renderTick, setRenderTick] = useState(0)
  const [extraTransTick, setExtraTransTick] = useState(0)
  const [matchedIdeas, setMatchedIdeas] = useState<Array<{ index: number; rects: HighlightRect[] }>>([])
  const [matchedAnnotations, setMatchedAnnotations] = useState<Array<{ item: Annotation; rects: HighlightRect[] }>>([])
  const [preview, setPreview] = useState<HighlightRect | null>(null)
  const start = useRef<{ x: number; y: number; pointer: number } | null>(null)
  const shell = useRef<HTMLDivElement>(null)
  const autoTriggered = useRef(false)

  useEffect(() => {
    autoTriggered.current = false
  }, [paperId, targetLang, page])

  useEffect(() => {
    const element = shell.current
    if (!element) return
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { root: element.closest('.reader-scroll'), rootMargin: '220px 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (visible && autoTranslate && !ready && !loading && !error && !autoTriggered.current) {
      autoTriggered.current = true
      onTranslate(false)
    }
  }, [visible, autoTranslate, ready, loading, error, onTranslate])

  useEffect(() => {
    if (!ready || !visible || staticDemo) {
      setSource(null)
      return
    }
    let active = true
    let task: PDFDocumentLoadingTask | undefined
    setRenderError(false)
    void pdfEngine().then(async engine => {
      if (!active) return
      const assets = new URL(import.meta.env.BASE_URL + 'pdfjs/', window.location.href)
      const assetUrl = (folder: string) => new URL(folder + '/', assets).href
      const pdfUrl = `/api/papers/${paperId}/pdf/translated/${encodeURIComponent(targetLang)}/${page}?v=${version}`
      task = engine.getDocument({
        url: pdfUrl,
        cMapUrl: assetUrl('cmaps'),
        cMapPacked: true,
        standardFontDataUrl: assetUrl('standard_fonts'),
        wasmUrl: assetUrl('wasm'),
        iccUrl: assetUrl('iccs'),
      })
      const document = await task.promise
      if (active) setSource(document)
    }).catch(() => {
      if (active) setRenderError(true)
    })
    return () => {
      active = false
      void task?.destroy().catch(() => {})
    }
  }, [paperId, targetLang, page, ready, visible, version])

  // Compute text-anchored highlights on the rendered translated TextLayer (zero drift onto blank space!)
  useEffect(() => {
    if (!ready || !source || !shell.current) {
      setMatchedIdeas([])
      setMatchedAnnotations([])
      return
    }
    const frame = requestAnimationFrame(() => {
      const container = shell.current
      if (!container) return
      const layer = container.querySelector<HTMLElement>('[data-pdf-text-layer]')
      if (!layer) return
      const surfaceRect = container.getBoundingClientRect()

      const nextIdeas: Array<{ index: number; rects: HighlightRect[] }> = []
      for (const { item, index } of ideas || []) {
        const rects = matchTextInPdfLayer(
          layer,
          surfaceRect,
          [item.translation || '', item.quote],
          item.rects[0]?.y,
        )
        if (rects.length) nextIdeas.push({ index, rects })
      }
      setMatchedIdeas(nextIdeas)

      const nextAnns: Array<{ item: Annotation; rects: HighlightRect[] }> = []
      const missingQuotes: string[] = []
      for (const item of annotations) {
        if (item.kind === 'area' && item.rects?.length) {
          nextAnns.push({ item, rects: item.rects })
          continue
        }
        const cacheKey = targetLang + ':' + item.quote
        const resolvedTrans = item.translation?.trim() || quoteTranslationCache.get(cacheKey) || ''
        const rects = matchTextInPdfLayer(
          layer,
          surfaceRect,
          [item.quote, resolvedTrans],
          item.rects?.[0]?.y,
        )
        if (rects.length) {
          nextAnns.push({ item, rects })
        } else if (!resolvedTrans && item.quote.trim().length >= 8 && translateQuote && targetLang === 'zh') {
          missingQuotes.push(item.quote)
        }
      }
      setMatchedAnnotations(nextAnns)

      if (missingQuotes.length && translateQuote) {
        for (const q of missingQuotes) {
          const cacheKey = targetLang + ':' + q
          if (quoteTranslationCache.has(cacheKey)) continue
          quoteTranslationCache.set(cacheKey, '')
          void translateQuote(q).then(translated => {
            if (translated.trim()) {
              quoteTranslationCache.set(cacheKey, translated.trim())
              setExtraTransTick(t => t + 1)
            }
          }).catch(() => {})
        }
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [ready, source, renderTick, extraTransTick, ideas, annotations, targetLang, translateQuote])

  function areaRect(x: number, y: number) {
    if (!start.current || !shell.current) return null
    return normalizedRect(shell.current.getBoundingClientRect(), Math.min(start.current.x, x),
      Math.min(start.current.y, y), Math.max(start.current.x, x), Math.max(start.current.y, y))
  }

  const fail = useCallback(() => setRenderError(true), [])
  const noopSize = useCallback(() => {}, [])
  const onRendered = useCallback(() => setRenderTick(t => t + 1), [])
  const pageTitle = lang === 'zh'
    ? `${targetLangLabel} · ${copy.pagePrefix} ${page} ${copy.pageSuffix}`
    : `${targetLangLabel} · ${copy.pagePrefix}${page}`

  return <section className="pdf-page pdf-translated-page" data-pdf-translated-page={page}>
    <div className="pdf-page-bar">
      <strong><Languages size={13} />{pageTitle}</strong>
      {!staticDemo && <button type="button" className="button small pdf-annotate" disabled={loading}
        onClick={() => onTranslate(ready)}>
        <RefreshCw size={12} className={loading ? 'spin' : ''} />
        {ready ? copy.retranslatePage : copy.translatePageBtn}
      </button>}
    </div>
    <div className={'pdf-image-shell pdf-surface pdf-translated-shell' + (areaMode ? ' area-mode' : '')} ref={shell}
      style={{ aspectRatio: size[0] + ' / ' + size[1] }}
      onPointerDown={event => {
        if (!areaMode || !ready || event.button !== 0) return
        event.preventDefault()
        window.getSelection()?.removeAllRanges()
        start.current = { x: event.clientX, y: event.clientY, pointer: event.pointerId }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        if (start.current?.pointer === event.pointerId) setPreview(areaRect(event.clientX, event.clientY))
      }}
      onPointerUp={event => {
        if (start.current?.pointer !== event.pointerId) return
        const rect = areaRect(event.clientX, event.clientY)
        start.current = null
        setPreview(null)
        const bounds = event.currentTarget.getBoundingClientRect()
        if (rect && rect.w * bounds.width >= 5 && rect.h * bounds.height >= 5) saveArea(page, rect)
      }}
      onLostPointerCapture={() => { start.current = null; setPreview(null) }}
      onClick={event => {
        if (areaMode || !ready || event.detail === 0 || window.getSelection()?.isCollapsed === false) return
        const point = normalizedRect(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY, event.clientX, event.clientY)
        const hit = [...matchedAnnotations].reverse().find(({ rects }) => rects.some(rect =>
          point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h))
        if (hit) {
          openAnnotation(hit.item.id)
          return
        }
        const hitIdea = matchedIdeas.find(({ rects }) => rects.some(rect =>
          point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h))
        if (hitIdea) openIdea(hitIdea.index)
      }}>
      {ready && source && !renderError ? (
        <>
          <PdfLayers source={source} page={1} displayPage={page} onError={fail} onSize={noopSize} onRendered={onRendered} />
          {!!matchedIdeas.length && <div className="pdf-idea-layer" aria-hidden="true">
            {matchedIdeas.flatMap(({ index: ideaIndex, rects }) => rects.map((rect, rectIndex) => <span
              key={'tr-idea-' + ideaIndex + '-' + rectIndex}
              className={'pdf-idea-highlight' + (activeIdea === ideaIndex ? ' active' : '')}
              style={rectStyle(rect)} />))}
          </div>}
          {!!matchedAnnotations.length && <div className="pdf-highlight-layer">
            {matchedAnnotations.flatMap(({ item, rects }) => rects.map((rect, index) =>
              <button key={'tr-ann-' + item.id + '-' + index} type="button" tabIndex={-1}
                aria-label={copy.openAnnotation} data-ink={item.color} style={rectStyle(rect)}
                className={'pdf-highlight' + (activeAnnotation === item.id ? ' active' : '') + (item.kind === 'area' ? ' area' : '')}
                onClick={event => { event.stopPropagation(); openAnnotation(item.id) }} />))}
          </div>}
          {preview && <div className="pdf-area-preview" style={rectStyle(preview)} />}
        </>
      ) : (
        <div className="pdf-translated-placeholder">
          {staticDemo ? (
            <p>{copy.splitPdfDemoHint}</p>
          ) : loading ? (
            <>
              <span className="spinner" />
              <p>{copy.translatingPdfPage.replace('{n}', String(page))}</p>
            </>
          ) : error ? (
            <>
              <p className="pdf-translated-error">{error}</p>
              <div className="pdf-translated-actions">
                <button type="button" className="button small" onClick={() => onTranslate(true)}>{copy.translatePageBtn}</button>
                <button type="button" className="button small primary" onClick={openSettings}><Settings size={13} />{copy.summaryConfigure}</button>
              </div>
            </>
          ) : (
            <>
              <Languages size={22} />
              <p>{copy.splitPdfIdleHint}</p>
              <button type="button" className="button small primary" onClick={() => onTranslate(false)}>
                <Languages size={13} />{copy.translatePageBtn}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  </section>
})
