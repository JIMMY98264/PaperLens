import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, RefObject, ReactNode } from 'react'
import { ArrowDown, ArrowUp, BookOpen, Columns2, Download, FileText, Hash, Highlighter, Languages, PanelLeft, PanelLeftClose, PanelLeftOpen, Scan, Search, Square, X } from 'lucide-react'
import type { Copy, Lang } from './i18n'
import MathText from './MathText'
import PdfPages from './PdfPages'
import type { Zoom } from './PdfPages'
import SelectionTools from './SelectionTools'
import type { SelectionAction } from './SelectionTools'
import ReadingFont, { useReadingFont } from './ReadingFont'
import SummaryCard from './SummaryCard'
import type { SummaryState } from './SummaryCard'
import { PDF_TARGET_LANGUAGES } from './usePdfTranslate'
import type { PdfTargetLang, SplitPdfState } from './usePdfTranslate'
import type { Destination, ReadingMode, Selection } from './research'
import { staticDemo } from './types'
import type { Annotation, AnnotationDraft, HighlightRect, IdeaHighlight, Paper, Paragraph } from './types'

type ReaderProps = {
  mode: ReadingMode
  changeMode: (mode: ReadingMode) => void
  destination: Destination | null
  bilingual: boolean
  toggleBilingual: () => void
  translated: Record<string, string>
  translationStatus: string
  selectionAction: (action: SelectionAction, selection: Selection) => Promise<string | null>
  saveAnnotation: (draft: AnnotationDraft) => Promise<void>
  translateAnnotation: (text: string, context?: string) => Promise<string>
  openAnnotation: (id: string) => void
  activeAnnotation: string
  orderedIdeas: IdeaHighlight[]
  openIdea: (index: number) => void
  activeIdea: number | null
  splitPdf: SplitPdfState
  splitPanelsOpen: boolean
  toggleSplitPanels: () => void
  leftCollapsed: boolean
  toggleLeftCollapsed: () => void
  saveArea: (page: number, rect: HighlightRect) => void
  annotatePage: (page: number) => void
  pageChange: (page: number) => void
  paper: Paper
  summary: SummaryState
  viewport: RefObject<HTMLDivElement | null>
  sectionId: string
  flash: string
  activeAnchors: string[]
  copy: Copy
  lang: Lang
  select: (ids: string[], navigate?: boolean) => void
  changeSection: (id: string) => void
}

function highlighted(text: string, query: string): ReactNode {
  if (!query) return text
  const escaped = query.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(escaped, 'giu')
  const parts = []
  let end = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index!
    parts.push(text.slice(end, start), <mark key={start}>{match[0]}</mark>)
    end = start + match[0].length
  }
  parts.push(text.slice(end))
  return parts
}

function InlineText({ paragraph, paper, query, activeAnchors, select, annotations, openAnnotation, copy }: {
  paragraph: Paragraph; paper: Paper; query: string; activeAnchors: string[]; select: ReaderProps['select']
  annotations: Annotation[]; openAnnotation: (id: string) => void; copy: Copy
}) {
  // PDF reference offsets use Unicode code points. JavaScript matches run on UTF-16.
  const offsets = [0]
  for (const character of paragraph.text) offsets.push(offsets[offsets.length - 1] + character.length)
  const ranges = annotations.flatMap(item => {
    const quote = item.quote.trim()
    if (!quote) return []
    const pattern = quote.split(/\s+/).map(part => part.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&')).join('\\s+')
    return [...paragraph.text.matchAll(new RegExp(pattern, 'giu'))].map(match =>
      ({ start: match.index!, end: match.index! + match[0].length, item }))
  })

  function decorate(start: number, end: number) {
    if (start >= end) return null
    const applicable = ranges.filter(range => range.start < end && range.end > start)
    if (!applicable.length) return highlighted(paragraph.text.slice(start, end), query)
    const breaks = [...new Set([start, end, ...applicable.flatMap(range =>
      [Math.max(start, range.start), Math.min(end, range.end)])])].sort((a, b) => a - b)
    return breaks.slice(0, -1).map((point, index) => {
      const text = highlighted(paragraph.text.slice(point, breaks[index + 1]), query)
      const range = [...applicable].reverse().find(candidate => candidate.start <= point && candidate.end > point)
      return range ? <span key={point} className="annotation-highlight" data-ink={range.item.color}
        tabIndex={0} role="button" aria-label={copy.openAnnotation}
        onClick={() => { if (window.getSelection()?.isCollapsed !== false) openAnnotation(range.item.id) }}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openAnnotation(range.item.id) }
        }}>{text}</span> : <Fragment key={point}>{text}</Fragment>
    })
  }

  const parts = []
  let end = 0
  for (const reference of paragraph.references) {
    const start = offsets[reference.start]
    const finish = offsets[reference.end]
    const { anchor_ids } = reference
    parts.push(decorate(end, start))
    const overlap = ranges.find(range => range.start < finish && range.end > start)
    const isActive = anchor_ids.some(id => activeAnchors.includes(id))
    parts.push(anchor_ids.length ? <Fragment key={start}><button type="button"
      className={'citation ' + paper.anchors[anchor_ids[0]].type + (isActive ? ' active' : '') + (overlap ? ' annotation-reference' : '')}
      data-ink={overlap?.item.color} title={anchor_ids.map(id => paper.anchors[id].label).join(', ')}
      onMouseEnter={() => select(anchor_ids)} onFocus={() => select(anchor_ids)} onClick={() => select(anchor_ids, true)}
    >{highlighted(paragraph.text.slice(start, finish), query)}</button>
      {overlap && <button className="annotation-reference-dot" type="button" data-ink={overlap.item.color}
        title={copy.openAnnotation} aria-label={copy.openAnnotation} onClick={() => openAnnotation(overlap.item.id)} />}
    </Fragment> : <Fragment key={start}>{decorate(start, finish)}</Fragment>)
    end = finish
  }
  parts.push(decorate(end, paragraph.text.length))
  return parts.map((part, i) => <Fragment key={i}>{part}</Fragment>)
}

export default function Reader({ paper, viewport, sectionId, flash, activeAnchors, copy, lang, select, changeSection,
  mode, changeMode, destination, bilingual, toggleBilingual, translated, translationStatus, selectionAction,
  saveAnnotation, translateAnnotation, openAnnotation, orderedIdeas, openIdea, activeIdea, splitPdf, splitPanelsOpen, toggleSplitPanels,
  leftCollapsed, toggleLeftCollapsed, annotatePage, pageChange, activeAnnotation, saveArea, summary }: ReaderProps) {
  const [query, setQuery] = useState('')
  const [current, setCurrent] = useState(1)
  const [count, setCount] = useState(0)
  const [progress, setProgress] = useState(0)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [areaMode, setAreaMode] = useState(false)
  const [showIdeas, setShowIdeas] = useState(true)
  const nextIdea = useRef(0)
  const ideaCount = orderedIdeas.length
  const font = useReadingFont()
  const [page, setPage] = useState(1)
  const pageRef = useRef(1)
  const input = useRef<HTMLInputElement>(null)
  const trimmed = query.trim()
  const sections = useMemo(() => paper.sections.filter(section => section.paragraphs.length || section.title !== 'Overview'), [paper.sections])
  const annotationCandidates = useMemo(() => {
    const paragraphs = new Map(sections.flatMap(section => section.paragraphs).map(p => [p.id, p]))
    const groups = new Map<string | number, Annotation[]>()
    for (const item of paper.annotations || []) {
      const original = paragraphs.get(item.paragraph_id)
      const normalized = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ')
      const key = original?.page === item.page && normalized(original.text).includes(normalized(item.quote)) ? original.id : item.page
      groups.set(key, [...(groups.get(key) || []), item])
    }
    return groups
  }, [paper.annotations, sections])
  const formatPage = (n: number) => lang === 'zh' ? `第 ${n} 页` : `p. ${n}`

  useEffect(() => { nextIdea.current = 0 }, [orderedIdeas])

  function jumpToIdea() {
    const anchors = viewport.current?.querySelectorAll<HTMLElement>('[data-pdf-idea-start]')
    if (!anchors?.length) return
    const index = nextIdea.current % anchors.length
    const target = anchors[index]
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
    target.classList.remove('idea-pulse')
    void target.offsetWidth
    target.classList.add('idea-pulse')
    const ideaIndex = Number(target.dataset.pdfIdeaStart)
    if (!Number.isNaN(ideaIndex)) openIdea(ideaIndex)
    nextIdea.current = index + 1
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useLayoutEffect(() => {
    const marks = viewport.current?.querySelectorAll('mark')
    marks?.forEach((mark, index) => mark.classList.toggle('current-match', index === current - 1))
  }, [trimmed, current, viewport])

  useLayoutEffect(() => {
    if (!destination || destination.mode !== mode) return
    const isIdea = destination.id.startsWith('pdf-idea-')
    if (isIdea && !showIdeas) setShowIdeas(true)
    const frame = requestAnimationFrame(() => {
      const item = document.getElementById(destination.id)
      if (item && viewport.current?.contains(item)) {
        item.scrollIntoView({ block: isIdea ? 'center' : 'start', inline: 'nearest', behavior: 'smooth' })
        if (isIdea) {
          item.classList.remove('idea-pulse')
          void item.offsetWidth
          item.classList.add('idea-pulse')
        }
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [destination, mode, viewport, showIdeas])

  function move(step: number) {
    if (!count) return
    const next = (current + step - 1 + count) % count + 1
    setCurrent(next)
    viewport.current?.querySelectorAll('mark')[next - 1]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  return <main className="pane reader" aria-label={copy.reader}>
    <div className="pane-bar">
      <div className="reader-bar-left">
        {mode !== 'split' && <button type="button" className={'icon-button mini-icon nav-collapse-btn' + (leftCollapsed ? ' active' : '')}
          title={(leftCollapsed ? copy.expandNav : copy.collapseNav) + ' (Ctrl+\\)'}
          aria-label={leftCollapsed ? copy.expandNav : copy.collapseNav}
          aria-pressed={leftCollapsed} onClick={toggleLeftCollapsed}>
          {leftCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>}
        {paper.has_pdf ? <div className="segmented reader-mode" aria-label={copy.reader}>
          <button aria-pressed={mode === 'pdf'} className={mode === 'pdf' ? 'active' : ''} onClick={() => changeMode('pdf')}>{copy.pdfView}</button>
          <button aria-pressed={mode === 'split'} className={mode === 'split' ? 'active' : ''} onClick={() => changeMode('split')}>
            <Columns2 size={13} />{copy.splitPdfView}
          </button>
          <button aria-pressed={mode === 'reflow'} className={mode === 'reflow' ? 'active' : ''} onClick={() => changeMode('reflow')}>{copy.reflow}</button>
        </div> : <div className="reader-title-mini"><BookOpen size={14} /><span>{paper.title}</span></div>}
      </div>
      {mode === 'pdf' || mode === 'split' ? <div className="pdf-toolbar-actions">
      {mode === 'split' && <>
        <select className="pdf-zoom pdf-lang-select" aria-label={copy.targetPdfLang} title={copy.targetPdfLang}
          value={splitPdf.lang} onChange={event => splitPdf.setLang(event.target.value as PdfTargetLang)}>
          {PDF_TARGET_LANGUAGES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
        </select>
        {!staticDemo && (splitPdf.batchRunning ? (
          <button type="button" className="button small" onClick={splitPdf.stopAll}>
            <Square size={12} /><span>{copy.stopTranslateAll} ({splitPdf.readyPages.size}/{paper.page_count})</span>
          </button>
        ) : (
          <button type="button" className="button small primary" onClick={splitPdf.translateAll}
            disabled={splitPdf.readyPages.size >= paper.page_count}>
            <Languages size={13} /><span>{copy.translateAllPages} ({splitPdf.readyPages.size}/{paper.page_count})</span>
          </button>
        ))}
        {!staticDemo && <button type="button" className="button small" disabled={splitPdf.exportingTranslated || splitPdf.readyPages.size === 0}
          onClick={() => void splitPdf.exportTranslatedPdf('dual')} title={copy.exportDualPdf}>
          <Columns2 size={13} /><span className="split-btn-label">{copy.exportDualPdf}</span>
        </button>}
        {!staticDemo && <button type="button" className="button small" disabled={splitPdf.exportingTranslated || splitPdf.readyPages.size === 0}
          onClick={() => void splitPdf.exportTranslatedPdf('single')} title={copy.exportTranslatedPdf}>
          <Download size={13} /><span className="split-btn-label">{copy.exportTranslatedPdf}</span>
        </button>}
        <button type="button" className={'button small' + (splitPanelsOpen ? ' active' : '')}
          aria-pressed={splitPanelsOpen} title={copy.toggleSidebars} onClick={toggleSplitPanels}>
          <PanelLeft size={13} /><span className="split-btn-label">{copy.toggleSidebars}</span>
        </button>
      </>}
      <div className="idea-actions">
        <button type="button" className={'button small idea-toggle' + (showIdeas && ideaCount ? ' active' : '')}
          aria-label={copy.ideaHighlights} title={ideaCount ? copy.ideaHighlights : copy.noIdeaLocations}
          aria-pressed={showIdeas && ideaCount > 0} disabled={!ideaCount} onClick={() => setShowIdeas(value => !value)}>
          <Highlighter size={14} />{!!ideaCount && <span>{ideaCount}</span>}
        </button>
        {!!ideaCount && <button type="button" className="button small idea-next" title={copy.nextIdea}
          aria-label={copy.nextIdea} disabled={!showIdeas} onClick={jumpToIdea}><ArrowDown size={13} /></button>}
      </div>
      <button className={'button small area-toggle' + (areaMode ? ' active' : '')}
        aria-pressed={areaMode} aria-label={copy.areaSelect} title={copy.areaSelect}
        onClick={() => setAreaMode(value => !value)}><Scan size={14} /><span>{copy.areaSelect}</span></button>
      {mode === 'pdf' && <select className="pdf-zoom" aria-label={copy.pdfZoom} value={zoom} onChange={event => setZoom(event.target.value as Zoom)}>
        <option value="fit">{copy.fitWidth}</option><option value="75">75%</option><option value="100">100%</option><option value="125">125%</option>
      </select>}</div> : <>
      <ReadingFont copy={copy} font={font} />
      <button className={'button small bilingual-toggle' + (bilingual ? ' active' : '')} aria-pressed={bilingual}
        onClick={toggleBilingual}>{copy.bilingual}</button>
      <form className="search" role="search" onSubmit={event => { event.preventDefault(); move(event.nativeEvent instanceof KeyboardEvent && event.nativeEvent.shiftKey ? -1 : 1) }}>
        <Search size={14} />
        <input ref={input} placeholder={copy.findPlaceholder} aria-label={copy.findPlaceholder} value={query} onChange={event => {
          setQuery(event.target.value)
          setCurrent(1)
          requestAnimationFrame(() => {
            const marks = viewport.current?.querySelectorAll('mark')
            setCount(marks?.length || 0)
            marks?.[0]?.scrollIntoView({ block: 'center' })
          })
        }} />
        {!trimmed && <kbd>Ctrl K</kbd>}
        {trimmed && <>
          <span className="search-count">{count ? current : 0}/{count}</span>
          <button type="button" aria-label={copy.previousMatch} onClick={() => move(-1)}><ArrowUp size={13} /></button>
          <button type="button" aria-label={copy.nextMatch} onClick={() => move(1)}><ArrowDown size={13} /></button>
          <button type="button" aria-label={copy.clearSearch} onClick={() => { setQuery(''); setCount(0); input.current?.focus() }}><X size={13} /></button>
        </>}
      </form></>}
    </div>
    <div className="reading-progress-track" aria-hidden="true">
      <div className="reading-progress-fill" style={{ width: progress + '%' }} />
    </div>
    {mode === 'reflow' && bilingual && translationStatus && <div className="translation-status" role="status">{translationStatus}</div>}
    <div className={'reader-scroll' + (mode === 'pdf' || mode === 'split' ? ' pdf-scroll' : '')} ref={viewport} onScroll={event => {
      const root = event.currentTarget
      const maxScroll = Math.max(1, root.scrollHeight - root.clientHeight)
      setProgress(Math.min(100, Math.round((root.scrollTop / maxScroll) * 100)))
      const top = root.getBoundingClientRect().top
      if (mode === 'pdf' || mode === 'split') {
        const pages = root.querySelectorAll<HTMLElement>('[data-pdf-page]')
        let low = 0, high = pages.length - 1
        while (low < high) {
          const middle = Math.ceil((low + high) / 2)
          if (pages[middle].getBoundingClientRect().top <= top + 56) low = middle
          else high = middle - 1
        }
        const pageNumber = low + 1
        if (pageRef.current !== pageNumber) {
          pageRef.current = pageNumber
          setPage(pageNumber)
          pageChange(pageNumber)
          const matched = sections.find(section => section.page === pageNumber) ||
            [...sections].reverse().find(section => section.page < pageNumber)
          changeSection(matched?.id || '')
        }
        return
      }
      const observed = Array.from(root.querySelectorAll<HTMLElement>('[data-reading-section]'))
      const activeSection = [...observed].reverse().find(item => item.getBoundingClientRect().top <= top + 48)
      changeSection(activeSection?.id || observed[0]?.id || '')
      if (activeSection) {
        const visible = [...activeSection.querySelectorAll<HTMLElement>('p[data-page]')]
          .reverse().find(item => item.getBoundingClientRect().top <= top + 48)
        pageChange(Number(visible?.dataset.page || activeSection.dataset.startPage || 1))
      }
    }}>
      <SummaryCard copy={copy} state={summary} />
      {mode === 'pdf' || mode === 'split' ? <PdfPages paper={paper} zoom={zoom} copy={copy} lang={lang} select={select} annotatePage={annotatePage}
        areaMode={areaMode} saveArea={saveArea} openAnnotation={openAnnotation} activeAnnotation={activeAnnotation}
        orderedIdeas={orderedIdeas} openIdea={openIdea} activeIdea={activeIdea} showIdeas={showIdeas}
        translateQuote={translateAnnotation} split={mode === 'split' ? splitPdf : undefined} />
        : <div className="paper-content" style={font.family ? { '--font-reading': font.family } as CSSProperties : undefined}>
        <header className="paper-header">
          <div className="paper-kind"><FileText size={12} />{paper.paper_id === 'paperlens-demo' ? copy.samplePaper : copy.researchPaper}</div>
          <h1>{highlighted(paper.title, trimmed)}</h1>
          <div className="paper-meta"><span>{paper.page_count} {copy.pagesUnit}</span><span className="meta-dot" /><span>{sections.length} {copy.sectionsUnit}</span><span className="meta-dot" /><span>{paper.parser_engine === 'mineru' ? 'MinerU' : 'PyMuPDF'}</span></div>
        </header>
        {sections.map(section => {
          const abstract = /^(abstract|摘要)[.:：]?$/i.test(section.title)
          return <section id={section.id} data-reading-section data-start-page={section.page} key={section.id}
            className={(abstract ? 'paper-section abstract' : 'paper-section') + (flash === section.id ? ' flash' : '')}>
            <div className="section-heading">
              <h2>{highlighted(section.title, trimmed)}</h2>
              <span>{formatPage(section.page)}</span>
            </div>
            {section.paragraphs.map(paragraph => <div className="paragraph-group" id={paragraph.id} key={paragraph.id}>
              {paragraph.table_rows ? <div className="reflow-table"><table><tbody>
                {paragraph.table_rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{highlighted(cell, trimmed)}</td>)}</tr>)}
              </tbody></table></div> : <p data-page={paragraph.page}>
                {paragraph.latex ? <MathText text={paragraph.latex} /> :
                  <InlineText paragraph={paragraph} paper={paper} query={trimmed} activeAnchors={activeAnchors} select={select}
                    copy={copy} openAnnotation={openAnnotation}
                    annotations={[...(annotationCandidates.get(paragraph.id) || []), ...(annotationCandidates.get(paragraph.page) || [])]} />}
              </p>}
              {bilingual && translated[paragraph.id] && <p className="translated-paragraph">{translated[paragraph.id]}</p>}
            </div>)}
          </section>
        })}
        {!sections.length && <p className="no-sections">{paper.has_pdf ? copy.scanHint : copy.noSections}</p>}
      </div>}
    </div>
    <SelectionTools key={mode} viewport={viewport} copy={copy} perform={selectionAction} paper={paper}
      areaMode={(mode === 'pdf' || mode === 'split') && areaMode} save={saveAnnotation} translate={translateAnnotation} />
    <div className="reader-status">
      <div className="reader-status-left"><Hash size={13} /><span>{sections.find(section => section.id === sectionId)?.title || copy.paperOverview}</span></div>
      <span className="reader-progress-label">{mode === 'pdf' || mode === 'split' ? formatPage(page) + ' · ' : ''}{progress}%</span>
    </div>
  </main>
}
