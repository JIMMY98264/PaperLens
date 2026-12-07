import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, PDFPageProxy, RenderTask, TextLayer as TextLayerType } from 'pdfjs-dist'

export async function pdfEngine() {
  const [pdf, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  return pdf
}

export default function PdfLayers({ source, page, displayPage, onError, onSize, onRendered }: {
  source: PDFDocumentProxy; page: number; displayPage?: number; onError: () => void; onSize: (size: [number, number]) => void; onRendered?: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const [pdfPage, setPdfPage] = useState<PDFPageProxy | null>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    let active = true
    source.getPage(page).then(value => {
      if (!active) return
      const viewport = value.getViewport({ scale: 1 })
      onSize([viewport.width, viewport.height])
      setPdfPage(value)
    }).catch(() => { if (active) onError() })
    return () => { active = false }
  }, [source, page, onError, onSize])

  useEffect(() => {
    const container = canvas.current?.parentElement
    if (!container) return
    const observer = new ResizeObserver(entries => setWidth(Math.round(entries[0].contentRect.width)))
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const surface = canvas.current
    const text = layer.current
    if (!pdfPage || !surface || !text || !width) return
    let active = true
    let render: RenderTask | undefined
    let selection: TextLayerType | undefined
    const scale = width / pdfPage.getViewport({ scale: 1 }).width
    const viewport = pdfPage.getViewport({ scale })
    const ratio = Math.min(devicePixelRatio || 1, 4096 / Math.max(viewport.width, viewport.height))
    surface.width = Math.round(viewport.width * ratio)
    surface.height = Math.round(viewport.height * ratio)
    text.style.setProperty('--total-scale-factor', String(scale * pdfPage.userUnit))
    text.replaceChildren()
    void pdfEngine().then(async api => {
      if (!active) return
      render = pdfPage.render({ canvas: surface, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] })
      selection = new api.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: text, viewport })
      await Promise.all([render.promise, selection.render()])
      if (active) onRendered?.()
    }).catch(() => { if (active) onError() })
    return () => {
      active = false
      render?.cancel()
      selection?.cancel()
    }
  }, [pdfPage, width, onError, onRendered])

  return <>
    <canvas ref={canvas} aria-hidden="true" className="pdf-canvas" />
    <div ref={layer} className="textLayer pdf-text-layer" data-pdf-text-layer={displayPage ?? page} />
  </>
}
