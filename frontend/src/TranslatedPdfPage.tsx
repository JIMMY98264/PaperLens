import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Languages, RefreshCw, Settings } from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import PdfLayers, { pdfEngine } from './PdfLayers'
import type { Copy, Lang } from './i18n'
import { staticDemo } from './types'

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
  onTranslate: (force?: boolean) => void
  openSettings: () => void
}) {
  const [visible, setVisible] = useState(false)
  const [source, setSource] = useState<PDFDocumentProxy | null>(null)
  const [renderError, setRenderError] = useState(false)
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

  const fail = useCallback(() => setRenderError(true), [])
  const noopSize = useCallback(() => {}, [])
  const pageTitle = lang === 'zh'
    ? `${targetLangLabel} · ${copy.pagePrefix} ${page} ${copy.pageSuffix}`
    : `${targetLangLabel} · ${copy.pagePrefix}${page}`

  return <section className="pdf-page pdf-translated-page">
    <div className="pdf-page-bar">
      <strong><Languages size={13} />{pageTitle}</strong>
      {!staticDemo && <button type="button" className="button small pdf-annotate" disabled={loading}
        onClick={() => onTranslate(ready)}>
        <RefreshCw size={12} className={loading ? 'spin' : ''} />
        {ready ? copy.retranslatePage : copy.translatePageBtn}
      </button>}
    </div>
    <div className="pdf-image-shell pdf-surface pdf-translated-shell" ref={shell}
      style={{ aspectRatio: size[0] + ' / ' + size[1] }}>
      {ready && source && !renderError ? (
        <PdfLayers source={source} page={1} onError={fail} onSize={noopSize} />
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
