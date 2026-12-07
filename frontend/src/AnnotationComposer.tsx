import { useState } from 'react'
import { Check, Languages } from 'lucide-react'
import { annotationLabels, colors, tags } from './annotation'
import type { Copy } from './i18n'
import type { AnnotationDraft } from './types'

export default function AnnotationComposer({ initial, copy, pageLabel, pageCount, choosePage, onSave, onTranslate, onCancel }: {
  initial: AnnotationDraft; copy: Copy; pageLabel: (page: number) => string; pageCount: number; choosePage?: boolean
  onSave: (draft: AnnotationDraft) => Promise<void>; onTranslate: (text: string) => Promise<string>; onCancel: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [busy, setBusy] = useState<'save' | 'translate' | ''>('')
  const [error, setError] = useState('')
  const { tags: tagLabels, colors: colorLabels } = annotationLabels(copy)
  const valid = !!draft.rects?.length || [draft.quote, draft.translation, draft.comment].some(item => item.trim())

  async function save() {
    if (!valid) return
    setBusy('save')
    setError('')
    try {
      await onSave(draft)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.annotationFailed)
      setBusy('')
    }
  }

  async function translate() {
    if (!draft.quote.trim()) return
    setBusy('translate')
    setError('')
    try {
      const translation = await onTranslate(draft.quote)
      setDraft(current => ({ ...current, translation }))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.translationUnavailable)
    } finally {
      setBusy('')
    }
  }

  return <form className="annotation-composer" aria-label={copy.annotationComposer} onSubmit={event => { event.preventDefault(); void save() }}>
    <fieldset disabled={!!busy}>
      <div className="composer-header">
        <strong>{copy.annotationComposer}</strong>
        {choosePage ? <label className="composer-page">{copy.annotationPage}
          <input type="number" min={1} max={pageCount} required value={draft.page || ''}
            onChange={event => setDraft({ ...draft, page: Number(event.target.value), section_id: '', paragraph_id: '' })} />
        </label> : <span className="annotation-page">{pageLabel(draft.page)}</span>}
      </div>
      <div className="composer-choices">
        <label>{copy.annotationTag}
          <select value={draft.tag} onChange={event => setDraft({ ...draft, tag: event.target.value as AnnotationDraft['tag'] })}>
            {tags.map(tag => <option key={tag} value={tag}>{tagLabels[tag]}</option>)}
          </select>
        </label>
        <div className="annotation-colors" role="group" aria-label={copy.annotationColor}>
          {colors.map(color => <button key={color} className="annotation-swatch" type="button" data-ink={color}
            aria-label={colorLabels[color]} title={colorLabels[color]} aria-pressed={draft.color === color}
            onClick={() => setDraft({ ...draft, color })} />)}
        </div>
      </div>
      <label>{copy.annotationQuote}
        <textarea rows={2} maxLength={4000} placeholder={copy.annotationQuoteHint} value={draft.quote}
          onChange={event => setDraft({ ...draft, quote: event.target.value })} />
      </label>
      <label className="composer-translation">{copy.annotationTranslation}
        <textarea rows={2} maxLength={4000} value={draft.translation} onChange={event => setDraft({ ...draft, translation: event.target.value })} />
      </label>
      <button className="button small translation-fill" type="button" disabled={!draft.quote.trim()}
        onClick={() => void translate()}><Languages size={13} />{busy === 'translate' ? copy.researchWorking : copy.enToZh}</button>
      <label>{copy.annotationComment}
        <textarea rows={2} maxLength={8000} value={draft.comment} onChange={event => setDraft({ ...draft, comment: event.target.value })} />
      </label>
      {error && <p className="annotation-error" role="alert">{error}</p>}
      <div className="composer-actions">
        <button type="button" className="button small" onClick={onCancel}>{copy.cancelAnnotation}</button>
        <button className="button primary small" type="submit" disabled={!valid}><Check size={14} />{busy === 'save' ? copy.researchWorking : copy.saveAnnotation}</button>
      </div>
    </fieldset>
  </form>
}
