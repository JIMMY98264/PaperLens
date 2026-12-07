import { lazy, Suspense, useEffect, useState } from 'react'
import { BookmarkPlus, BookOpenText, Check, Download, FilePlus2, FileText, Languages, Pencil, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import AnnotationComposer from './AnnotationComposer'
import WalkthroughView from './WalkthroughView'
import { annotationLabels, colors, newAnnotation, tags } from './annotation'
import type { Copy } from './i18n'
import type { Annotation, AnnotationColor, AnnotationDraft, AnnotationTag, IdeaHighlight } from './types'

const Markdown = lazy(() => import('react-markdown'))

export type NotesMode = 'cards' | 'walkthrough' | 'free'

export function ExportActions({ copy, pdfDisabled, busy, download, compact = false }: {
  copy: Copy; pdfDisabled: string; busy: boolean; download: (format: 'pdf' | 'markdown') => void; compact?: boolean
}) {
  return <div className={'annotation-exports' + (compact ? ' compact' : '')}>
    <span className="pdf-export-wrap" title={pdfDisabled || undefined} tabIndex={pdfDisabled ? 0 : undefined}
      aria-label={pdfDisabled || undefined}>
      <button type="button" className="button primary" disabled={busy || !!pdfDisabled} onClick={() => download('pdf')}>
        <FileText size={15} />{copy.exportAnnotatedPdf}
      </button>
    </span>
    <button type="button" className="button" disabled={busy} onClick={() => download('markdown')}>
      <Download size={15} />{copy.exportMarkdown}
    </button>
  </div>
}

export default function NotesPanel({ copy, annotations, ideas = [], pageCount, currentPage, pageLabel, focus, focusIdea, mode, setMode,
  quickDraft, closeDraft, saveAnnotation, translateDraft, translateCard, translateIdea, saveIdeaAsAnnotation, deleteCard, jump, jumpIdea,
  notes, setNotes, saveNotes, dirty, saving, pdfDisabled, download,
  walkthrough = '', walkthroughPending = false, walkthroughIssue = '', generateWalkthrough, appendWalkthroughToNotes }: {
  copy: Copy; annotations: Annotation[]; ideas?: IdeaHighlight[]; pageCount: number; currentPage: number; pageLabel: (page: number) => string
  focus: { id: string } | null; focusIdea?: { index: number; seq: number } | null; mode: NotesMode; setMode: (mode: NotesMode) => void
  quickDraft: AnnotationDraft | null; closeDraft: () => void
  saveAnnotation: (draft: AnnotationDraft, id?: string) => Promise<void>
  translateDraft: (quote: string) => Promise<string>; translateCard: (id: string) => Promise<void>
  translateIdea?: (index: number) => Promise<void>
  saveIdeaAsAnnotation?: (idea: IdeaHighlight) => Promise<void>
  deleteCard: (id: string) => Promise<void>; jump: (annotation: Annotation) => void; jumpIdea?: (index: number) => void
  notes: string; setNotes: (notes: string) => void; saveNotes: () => void; dirty: boolean; saving: boolean
  pdfDisabled: string; download: (format: 'pdf' | 'markdown') => void
  walkthrough?: string; walkthroughPending?: boolean; walkthroughIssue?: string
  generateWalkthrough?: (force: boolean) => void
  appendWalkthroughToNotes?: () => void
}) {
  const [tag, setTag] = useState<AnnotationTag | 'all' | 'idea'>('all')
  const [color, setColor] = useState<AnnotationColor | 'all'>('all')
  const [edit, setEdit] = useState<Annotation | null>(null)
  const [inlineNote, setInlineNote] = useState<{ id: string; comment: string } | null>(null)
  const [preview, setPreview] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState('')
  const [busyCard, setBusyCard] = useState('')
  const [error, setError] = useState('')
  const labels = annotationLabels(copy)
  const visible = tag === 'idea' ? [] : [...annotations].reverse().filter(item =>
    (tag === 'all' || tag === item.tag) && (color === 'all' || color === item.color))
  const showIdeas = ideas.length > 0 && (tag === 'all' || tag === 'idea') && color === 'all'

  useEffect(() => {
    if (!focus || mode !== 'cards') return
    setTag('all')
    setColor('all')
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById('annotation-' + focus.id)
      card?.scrollIntoView({ block: 'nearest' })
      if (card && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        card.animate([{ backgroundColor: 'var(--ann-wash)' }, { backgroundColor: 'var(--glass-soft)' }], { duration: 650 })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [focus, mode])

  useEffect(() => {
    if (!focusIdea || mode !== 'cards') return
    setTag(current => current === 'idea' ? 'idea' : 'all')
    setColor('all')
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById('idea-card-' + focusIdea.index)
      card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      if (card && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        card.animate([{ backgroundColor: 'var(--ann-wash)' }, { backgroundColor: 'var(--glass-soft)' }], { duration: 750 })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [focusIdea, mode])

  async function act(id: string, action: (id: string) => Promise<void>) {
    setBusyCard(id)
    setError('')
    try {
      await action(id)
      setConfirmDelete('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.annotationFailed)
    } finally {
      setBusyCard('')
    }
  }

  const [localDraft, setLocalDraft] = useState<AnnotationDraft | null>(null)
  const composer = quickDraft || edit || localDraft
  const close = () => { setEdit(null); setLocalDraft(null); closeDraft() }

  return <div className="notes-studio">
    <div className="notes-studio-content">
      <div className="segmented notes-switcher" role="group" aria-label={copy.notes}>
        <button className={mode === 'cards' ? 'active' : ''} aria-pressed={mode === 'cards'} onClick={() => setMode('cards')}>
          {copy.annotationCards} ({annotations.length + ideas.length})
        </button>
        <button className={mode === 'walkthrough' ? 'active' : ''} aria-pressed={mode === 'walkthrough'} onClick={() => setMode('walkthrough')}>
          <BookOpenText size={12} />{copy.walkthroughTab}{walkthrough ? ' •' : ''}
        </button>
        <button className={mode === 'free' ? 'active' : ''} aria-pressed={mode === 'free'} onClick={() => setMode('free')}>
          {copy.freeNotes}{dirty ? ' •' : ''}
        </button>
      </div>
      {mode === 'walkthrough' ? <div className="walkthrough-pane">
        <div className="walkthrough-toolbar">
          <span className="walkthrough-badge"><Sparkles size={12} />{copy.walkthroughTitle}</span>
          <div className="walkthrough-actions">
            {generateWalkthrough && <button type="button" className="button small" disabled={walkthroughPending}
              onClick={() => generateWalkthrough(!!walkthrough)}>
              <RefreshCw size={12} className={walkthroughPending ? 'spin' : ''} />
              {walkthrough ? copy.walkthroughRegenerate : copy.walkthroughGenerate}
            </button>}
            {walkthrough && appendWalkthroughToNotes && <button type="button" className="filter-pill"
              onClick={appendWalkthroughToNotes}>
              <FilePlus2 size={12} />{copy.walkthroughAppendToNotes}
            </button>}
          </div>
        </div>
        {walkthroughPending && <p className="summary-status" role="status">{copy.walkthroughLoading}</p>}
        {walkthroughIssue && <p className="annotation-error" role="alert">{walkthroughIssue}</p>}
        {walkthrough ? <WalkthroughView content={walkthrough} />
          : !walkthroughPending && <p className="annotation-empty">{copy.walkthroughEmpty}</p>}
      </div> : mode === 'cards' ? <>
        <div className="notes-filters">
          <div className="annotation-tag-filters" role="group" aria-label={copy.annotationTag}>
            <button type="button" className={'filter-pill' + (tag === 'all' ? ' active' : '')}
              aria-pressed={tag === 'all'} onClick={() => setTag('all')}>{copy.all}</button>
            {ideas.length > 0 && <button type="button" className={'filter-pill idea-filter-pill' + (tag === 'idea' ? ' active' : '')}
              aria-pressed={tag === 'idea'} onClick={() => { setTag('idea'); setColor('all') }}>
              <Sparkles size={11} />{copy.aiIdeaBadge} ({ideas.length})
            </button>}
            {tags.map(value => <button type="button" key={value} className={'filter-pill' + (value === tag ? ' active' : '')}
              aria-pressed={tag === value} onClick={() => setTag(value)}>{labels.tags[value]}</button>)}
          </div>
          <select className="annotation-color-filter" aria-label={copy.annotationColor} value={color}
            onChange={event => setColor(event.target.value as typeof color)}>
            <option value="all">{copy.allAnnotationColors}</option>
            {colors.map(value => <option key={value} value={value}>{labels.colors[value]}</option>)}
          </select>
        </div>
        <button className="button annotation-new" disabled={!!composer} onClick={() => setLocalDraft(newAnnotation(currentPage))}>
          <Plus size={15} />{copy.newAnnotation}
        </button>
        {composer && <AnnotationComposer key={quickDraft ? 'pdf-' + quickDraft.page : edit?.id || 'new'}
          initial={composer} copy={copy} pageLabel={pageLabel} pageCount={pageCount} choosePage={!!localDraft && !quickDraft && !edit}
          onTranslate={translateDraft} onCancel={close} onSave={async draft => { await saveAnnotation(draft, quickDraft ? undefined : edit?.id); close() }} />}
        {error && <p className="annotation-error" role="alert">{error}</p>}
        <div className="annotation-list">
          {visible.map(item => <article className={'annotation-card' + (focus?.id === item.id ? ' selected' : '')}
            data-ink={item.color} id={'annotation-' + item.id} key={item.id}>
            <header>
              <span className="annotation-tag">{item.kind === 'area' ? copy.areaAnnotation : labels.tags[item.tag]}</span>
              <button type="button" className="evidence-badge" onClick={() => jump(item)}>{pageLabel(item.page)}</button>
            </header>
            {item.quote && <blockquote>{item.quote}</blockquote>}
            {item.translation && <div className="annotation-translation"><strong>{copy.annotationTranslation}</strong><p>{item.translation}</p></div>}
            {inlineNote?.id === item.id ? <form className="inline-card-note" onSubmit={event => {
              event.preventDefault()
              void act(item.id, async () => {
                await saveAnnotation({ ...item, comment: inlineNote.comment }, item.id)
                setInlineNote(null)
              })
            }}>
              <textarea rows={2} maxLength={8000} autoFocus aria-label={copy.annotationComment}
                value={inlineNote.comment} onChange={event => setInlineNote({ id: item.id, comment: event.target.value })} />
              <div>
                <button type="button" className="filter-pill" disabled={!!composer || !!busyCard}
                  onClick={() => { setEdit({ ...item, comment: inlineNote.comment }); setInlineNote(null) }}>{copy.editDetails}</button>
                <button type="button" className="filter-pill" disabled={!!busyCard} onClick={() => setInlineNote(null)}>{copy.cancelAnnotation}</button>
                <button type="submit" className="button primary small" disabled={!!busyCard}>{copy.save}</button>
              </div>
            </form> : item.comment ? <p className="annotation-comment">{item.comment}</p> : null}
            {confirmDelete === item.id ? <div className="annotation-confirm">
              <span>{copy.deleteAnnotationConfirm}</span>
              <button className="button small" onClick={() => setConfirmDelete('')}>{copy.cancelAnnotation}</button>
              <button className="button small" disabled={!!busyCard} onClick={() => void act(item.id, deleteCard)}>{copy.deleteAnnotation}</button>
            </div> : <div className="annotation-card-actions">
              <button className="icon-button mini-icon" title={copy.editAnnotation} aria-label={copy.editAnnotation}
                disabled={!!composer || !!busyCard} onClick={() => { setError(''); setInlineNote({ id: item.id, comment: item.comment }) }}><Pencil size={14} /></button>
              {!item.comment && inlineNote?.id !== item.id && <button className="filter-pill" disabled={!!busyCard || !!composer}
                onClick={() => setInlineNote({ id: item.id, comment: '' })}>{copy.addInlineNote}</button>}
              <button className="icon-button mini-icon" title={copy.enToZh} aria-label={copy.enToZh}
                disabled={!item.quote.trim() || !!busyCard} onClick={() => void act(item.id, translateCard)}><Languages size={14} /></button>
              <button className="icon-button mini-icon" title={copy.deleteAnnotation} aria-label={copy.deleteAnnotation}
                disabled={!!busyCard} onClick={() => setConfirmDelete(item.id)}><Trash2 size={14} /></button>
              {busyCard === item.id && <span className="annotation-working" role="status">{copy.researchWorking}</span>}
            </div>}
          </article>)}
          {showIdeas && <>
            {visible.length > 0 && <div className="idea-section-divider">
              <Sparkles size={12} /><span>{copy.aiIdeaSection} ({ideas.length})</span>
            </div>}
            {ideas.map((idea, index) => {
              const cardKey = 'idea-' + index
              return <article className={'annotation-card idea-card' + (focusIdea?.index === index ? ' selected' : '')}
                data-ink="teal" id={'idea-card-' + index} key={idea.page + '-' + idea.quote}>
                <header>
                  <span className="annotation-tag idea-tag"><Sparkles size={11} />{copy.aiIdeaBadge} #{index + 1}</span>
                  <button type="button" className="evidence-badge" onClick={() => jumpIdea?.(index)}>{pageLabel(idea.page)}</button>
                </header>
                <blockquote>{idea.quote}</blockquote>
                {idea.translation && <div className="annotation-translation">
                  <strong>{copy.annotationTranslation}</strong>
                  <p>{idea.translation}</p>
                </div>}
                {idea.reason && <div className="idea-reason">
                  <strong>{copy.aiIdeaReason}</strong>
                  <p>{idea.reason}</p>
                </div>}
                <div className="annotation-card-actions">
                  {translateIdea && (!idea.translation ? <button type="button" className="filter-pill" disabled={!!busyCard}
                    onClick={() => void act(cardKey, () => translateIdea(index))}>
                    <Languages size={13} />{copy.enToZh}
                  </button> : <button type="button" className="icon-button mini-icon" title={copy.enToZh} aria-label={copy.enToZh}
                    disabled={!!busyCard} onClick={() => void act(cardKey, () => translateIdea(index))}>
                    <Languages size={14} />
                  </button>)}
                  {saveIdeaAsAnnotation && <button type="button" className="filter-pill" disabled={!!busyCard}
                    onClick={() => void act(cardKey, () => saveIdeaAsAnnotation(idea))}>
                    <BookmarkPlus size={13} />{copy.saveIdeaAsAnnotation}
                  </button>}
                  {busyCard === cardKey && <span className="annotation-working" role="status">{copy.researchWorking}</span>}
                </div>
              </article>
            })}
          </>}
          {!visible.length && !showIdeas && <p className="annotation-empty">{annotations.length || ideas.length ? copy.noFilteredAnnotations : copy.noAnnotations}</p>}
        </div>
      </> : <div className="notes free-notes">
        <div className="notes-header">
          <label htmlFor="notes-editor">{copy.readingNotes}</label>
          <div className="segmented" role="group" aria-label={copy.freeNotes}>
            <button className={!preview ? 'active' : ''} aria-pressed={!preview} onClick={() => setPreview(false)}>{copy.editNote}</button>
            <button className={preview ? 'active' : ''} aria-pressed={preview} onClick={() => setPreview(true)}>{copy.previewNote}</button>
          </div>
        </div>
        {preview ? <div className="notes-preview" id="notes-editor">
          {notes.trim() ? <Suspense fallback={<p>{copy.researchWorking}</p>}><Markdown skipHtml>{notes}</Markdown></Suspense>
            : <p className="annotation-empty">{copy.emptyNotes}</p>}
        </div> : <textarea id="notes-editor" value={notes} maxLength={300000} placeholder={copy.notesPlaceholder}
          onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
              event.preventDefault()
              if (dirty && !saving) saveNotes()
            }
          }} onChange={event => setNotes(event.target.value)} />}
        <div className="notes-actions"><span>{dirty ? copy.unsaved : copy.savedLocally}</span><button className="button primary small"
          disabled={!dirty || saving} onClick={saveNotes}><Check size={14} />{copy.save}</button></div>
      </div>}
    </div>
    <ExportActions copy={copy} pdfDisabled={pdfDisabled} busy={saving} download={download} />
  </div>
}
