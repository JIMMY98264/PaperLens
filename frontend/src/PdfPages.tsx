import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import PdfLayers, { pdfEngine } from './PdfLayers'
import TranslatedPdfPage from './TranslatedPdfPage'
import type { SplitPdfState } from './usePdfTranslate'
import { normalizedRect, rectStyle } from './pdfGeometry'
import { pageImage, staticDemo } from './types'
import type { Annotation, HighlightRect, IdeaHighlight, Paper } from './types'
import type { Copy, Lang } from './i18n'

export type Zoom = 'fit' | '75' | '100' | '125'

type IndexedIdea = { item: IdeaHighlight; index: number }

type PageTools = {
  copy: Copy; lang: Lang; areaMode: boolean; activeAnnotation: string; activeIdea: number | null
  select: (ids: string[], navigate?: boolean) => void
  annotatePage: (page: number) => void; openAnnotation: (id: string) => void; openIdea: (index: number) => void
  saveArea: (page: number, rect: HighlightRect) => void
  translateQuote?: (quote: string) => Promise<string>
}

const PdfPage = memo(function PdfPage({ page, paper, source, fallback, ids, annotations, ideas, zoom, copy, lang,
  select, annotatePage, openAnnotation, openIdea, areaMode, saveArea, activeAnnotation, activeIdea }: PageTools & {
  page: number; paper: Paper; source: PDFDocumentProxy | null; fallback: boolean; ids: string[]
  annotations: Annotation[]; ideas?: IndexedIdea[]; zoom: Zoom
}) {
  const [broken, setBroken] = useState(false)
  const [imageBroken, setImageBroken] = useState(false)
  const [visible, setVisible] = useState(false)
  const [actualSize, setActualSize] = useState<[number, number]>()
  const [preview, setPreview] = useState<HighlightRect | null>(null)
  const start = useRef<{ x: number; y: number; pointer: number } | null>(null)
  const shell = useRef<HTMLDivElement>(null)
  const fail = useCallback(() => setBroken(true), [])
  const size = actualSize || paper.page_sizes?.[page - 1] || [595, 842]
  const label = lang === 'zh' ? copy.pagePrefix + ' ' + page + ' ' + copy.pageSuffix : copy.pagePrefix + page
  const useImage = fallback || broken

  useEffect(() => {
    const element = shell.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting),
      { root: element.closest('.reader-scroll'), rootMargin: '360px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  function areaRect(x: number, y: number) {
    if (!start.current || !shell.current) return null
    return normalizedRect(shell.current.getBoundingClientRect(), Math.min(start.current.x, x),
      Math.min(start.current.y, y), Math.max(start.current.x, x), Math.max(start.current.y, y))
  }

  return <section id={'pdf-page-' + page} data-pdf-page={page} className="pdf-page"
    style={zoom === 'fit' ? undefined : { width: size[0] * 96 / 72 * Number(zoom) / 100 }}>
    <div className="pdf-page-bar"><strong>{label}</strong>
      {!!ids.length && <div className="pdf-anchors" aria-label={copy.pageAnchors}>
        {ids.map(id => <button key={id} type="button" className={'citation ' + paper.anchors[id].type}
          onMouseEnter={() => select([id])} onFocus={() => select([id])} onClick={() => select([id], true)}>
          {paper.anchors[id].label}
        </button>)}
      </div>}
      <button type="button" className="button small pdf-annotate" onClick={() => annotatePage(page)}><Plus size={13} />{copy.annotatePage}</button>
    </div>
    <div className={'pdf-image-shell pdf-surface' + (areaMode ? ' area-mode' : '')} ref={shell}
      style={{ aspectRatio: size[0] + ' / ' + size[1] }}
      onPointerDown={event => {
        if (!areaMode || event.button !== 0) return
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
        if (areaMode || event.detail === 0 || window.getSelection()?.isCollapsed === false) return
        const point = normalizedRect(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY, event.clientX, event.clientY)
        const hit = [...annotations].reverse().find(item => item.rects?.some(rect =>
          point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h))
        if (hit) {
          openAnnotation(hit.id)
          return
        }
        const hitIdea = ideas?.find(({ item }) => item.rects.some(rect =>
          point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h))
        if (hitIdea) openIdea(hitIdea.index)
      }}>
      {useImage ? imageBroken ? <p role="status">{copy.originalMissing}</p> :
        <img src={pageImage(paper.paper_id, page)} width={size[0]} height={size[1]} alt={label}
          loading={page === 1 ? 'eager' : 'lazy'} decoding="async" onError={() => setImageBroken(true)} />
        : source && visible ? <PdfLayers source={source} page={page} onError={fail} onSize={setActualSize} /> : null}
      {!!ideas?.length && <div className="pdf-idea-layer" aria-hidden="true">
        {ideas.flatMap(({ item, index: ideaIndex }) => item.rects.map((rect, rectIndex) => <span
          key={ideaIndex + '-' + rectIndex}
          id={rectIndex === 0 ? 'pdf-idea-' + ideaIndex : undefined}
          className={'pdf-idea-highlight' + (activeIdea === ideaIndex ? ' active' : '')}
          style={rectStyle(rect)}
          data-pdf-idea-start={rectIndex === 0 ? String(ideaIndex) : undefined} />))}
      </div>}
      {!!annotations.length && <div className="pdf-highlight-layer">
        {annotations.flatMap(item => (item.rects || []).map((rect, index) =>
          <button key={item.id + '-' + index} type="button" tabIndex={index === 0 && !areaMode ? 0 : -1}
            aria-label={copy.openAnnotation} data-ink={item.color} style={rectStyle(rect)}
            className={'pdf-highlight' + (activeAnnotation === item.id ? ' active' : '') + (item.kind === 'area' ? ' area' : '')}
            onClick={event => { event.stopPropagation(); openAnnotation(item.id) }} />))}
      </div>}
      {preview && <div className="pdf-area-preview" style={rectStyle(preview)} />}
    </div>
  </section>
})

function PdfPages({ paper, zoom, showIdeas, orderedIdeas, split, ...tools }: PageTools & {
  paper: Paper; zoom: Zoom; showIdeas: boolean; orderedIdeas: IdeaHighlight[]; split?: SplitPdfState
}) {
  const [source, setSource] = useState<PDFDocumentProxy | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (staticDemo) return
    let active = true
    let task: PDFDocumentLoadingTask | undefined
    void pdfEngine().then(async api => {
      if (!active) return
      const assets = new URL(import.meta.env.BASE_URL + 'pdfjs/', window.location.href)
      const url = (folder: string) => new URL(folder + '/', assets).href
      task = api.getDocument({
        url: '/api/papers/' + paper.paper_id + '/pdf', cMapUrl: url('cmaps'), cMapPacked: true,
        standardFontDataUrl: url('standard_fonts'), wasmUrl: url('wasm'), iccUrl: url('iccs'),
      })
      const document = await task.promise
      if (active) setSource(document)
    }).catch(() => { if (active) setFailed(true) })
    return () => {
      active = false
      void task?.destroy().catch(() => {})
    }
  }, [paper.paper_id])

  const byPage = useMemo(() => {
    const pages = new Map<number, Set<string>>()
    function add(page: number, ids: string[]) {
      if (!ids.length) return
      const links = pages.get(page) || new Set<string>()
      ids.forEach(id => { if (paper.anchors[id]) links.add(id) })
      pages.set(page, links)
    }
    for (const [id, anchor] of Object.entries(paper.anchors)) add(anchor.page, [id])
    for (const section of paper.sections) {
      for (const paragraph of section.paragraphs) add(paragraph.page, paragraph.references.flatMap(ref => ref.anchor_ids))
    }
    return pages
  }, [paper.anchors, paper.sections])

  const annotations = useMemo(() => {
    const pages = new Map<number, Annotation[]>()
    for (const item of paper.annotations || []) {
      if (item.rects?.length) pages.set(item.page, [...(pages.get(item.page) || []), item])
    }
    return pages
  }, [paper.annotations])

  const ideas = useMemo(() => {
    const pages = new Map<number, IndexedIdea[]>()
    orderedIdeas.forEach((item, index) => {
      if (item.rects.length) pages.set(item.page, [...(pages.get(item.page) || []), { item, index }])
    })
    return pages
  }, [orderedIdeas])

  return <div className={'pdf-pages' + (split ? ' split-pages' : '')}>
    {(failed || staticDemo) && <p className="pdf-fallback-message" role="status">{tools.copy.pdfImageMode}</p>}
    {!source && !failed && !staticDemo && <p className="pdf-fallback-message" role="status">{tools.copy.pdfLoading}</p>}
    {Array.from({ length: paper.page_count }, (_, i) => {
      const pageNumber = i + 1
      const originalNode = <PdfPage key={i} page={pageNumber} paper={paper} source={source}
        fallback={staticDemo || failed} zoom={split ? 'fit' : zoom} ids={[...(byPage.get(pageNumber) || [])]}
        annotations={annotations.get(pageNumber) || []} ideas={showIdeas ? ideas.get(pageNumber) : undefined} {...tools} />
      if (!split) return originalNode
      const size = paper.page_sizes?.[i] || [595, 842]
      return <div className="pdf-split-row" key={pageNumber}>
        {originalNode}
        <TranslatedPdfPage
          paperId={paper.paper_id}
          page={pageNumber}
          targetLang={split.lang}
          targetLangLabel={split.langLabel}
          size={size}
          ready={split.readyPages.has(pageNumber)}
          loading={split.loadingPages.has(pageNumber)}
          error={split.errors[pageNumber] || ''}
          version={split.versions[pageNumber] || 0}
          autoTranslate={split.autoTranslate}
          copy={tools.copy}
          lang={tools.lang}
          annotations={annotations.get(pageNumber) || []}
          ideas={showIdeas ? ideas.get(pageNumber) : undefined}
          activeAnnotation={tools.activeAnnotation}
          activeIdea={tools.activeIdea}
          areaMode={tools.areaMode}
          openAnnotation={tools.openAnnotation}
          openIdea={tools.openIdea}
          saveArea={tools.saveArea}
          translateQuote={tools.translateQuote}
          onTranslate={force => split.translatePage(pageNumber, force)}
          openSettings={split.openSettings}
        />
      </div>
    })}
  </div>
}

export default memo(PdfPages)
