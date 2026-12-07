import { useEffect, useRef, useState } from 'react'
import { ChevronsDownUp, ChevronsUpDown, Maximize, Minus, Plus } from 'lucide-react'
import type { Copy } from './i18n'
import type { Paper } from './types'

export default function Mindmap({ paper, jump, theme = 'light', copy }: {
  paper: Paper; jump: (id: string) => void; theme?: 'light' | 'dark'; copy: Copy
}) {
  const svg = useRef<SVGSVGElement>(null)
  const map = useRef<import('markmap-view').Markmap | null>(null)
  const rootRef = useRef<any>(null)
  const dragOrigin = useRef<{ x: number; y: number } | null>(null)
  const [status, setStatus] = useState<string>(copy.loadingMap)
  const [ready, setReady] = useState(false)
  const [panning, setPanning] = useState(false)
  const [mapMode, setMapMode] = useState<'both' | 'orig' | 'zh'>('both')
  const hasZh = !!paper.mindmap_zh && Object.keys(paper.mindmap_zh).length > 0

  useEffect(() => {
    const element = svg.current!
    let alive = true
    let frame = 0
    let resize: ResizeObserver | undefined
    let lastSize = { w: 0, h: 0 }
    setReady(false)
    setStatus(copy.loadingMap)
    Promise.all([import('markmap-lib/no-plugins'), import('markmap-view')]).then(async ([lib, view]) => {
      if (!alive) return
      const { root } = new lib.Transformer().transform(paper.mindmap_markdown)
      const valid = new Set(paper.sections.map(section => section.id))
      function replaceLinks(node: typeof root, depth = 0): string | undefined {
        const descendants = node.children.map(child => replaceLinks(child, depth + 1))
        const tag = node.content.match(/\s*\[sec:(sec_\d+)\]\s*$/)
        const id = depth === 0 ? undefined : tag && valid.has(tag[1]) ? tag[1] : descendants.find(Boolean)
        const plain = document.createElement('div')
        plain.innerHTML = node.content.replace(/\s*\[sec:sec_\d+\]\s*$/, '')
        // Use <span> instead of <button> so D3 drag-to-pan works smoothly anywhere on the canvas!
        const label = document.createElement('span')
        const shortTitle = paper.title.length > 16 ? paper.title.slice(0, 15).trim() + '…' : paper.title
        const source = (plain.textContent || '').replace(/\s+/g, ' ').trim()
        const original = document.createElement('span')
        original.className = 'map-orig'
        original.textContent = depth === 0 ? shortTitle : source
        label.append(original)
        if (depth === 0) label.title = paper.title
        const translation = paper.mindmap_zh?.[source]
        if (typeof translation === 'string' && translation !== source) {
          const chinese = document.createElement('span')
          chinese.className = 'map-zh'
          chinese.lang = 'zh-CN'
          chinese.textContent = translation
          label.append(chinese)
        }
        label.className = 'map-label' + (depth === 0 ? ' root-node' : '') + (id ? ' clickable' : '')
        if (id) label.dataset.section = id
        node.content = label.outerHTML
        return id
      }
      replaceLinks(root)
      rootRef.current = root

      const colors = theme === 'dark'
        ? ['#a882ff', '#4ade80', '#7dd3fc', '#eab308', '#a1a1aa']
        : ['#6246ea', '#0d9488', '#2563eb', '#d97706', '#52525b']
      const branches = new Map<string, number>()
      // Render initial layout with duration: 0 so nodes never flash bunched up at (0, 0).
      const instance = view.Markmap.create(element, {
        initialExpandLevel: 3,
        autoFit: false,
        pan: true,
        zoom: true,
        duration: 0,
        fitRatio: .90,
        maxInitialScale: 1.15,
        maxWidth: 245,
        paddingX: 10,
        spacingHorizontal: 46,
        spacingVertical: 16,
        color: node => {
          const branch = node.state.path.split('.')[1]
          if (!branch) return colors[0]
          if (!branches.has(branch)) branches.set(branch, branches.size)
          return colors[branches.get(branch)! % colors.length]
        },
      })
      map.current = instance
      await instance.setData(root)
      if (!alive) return
      // Wait two animation frames so foreignObject text metrics settle cleanly before fit().
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      if (!alive) return
      if (element.clientWidth > 0 && element.clientHeight > 0) {
        await instance.fit()
        lastSize = { w: element.clientWidth, h: element.clientHeight }
      }
      if (!alive) return
      instance.setOptions({ duration: 180 })
      setStatus('')
      setReady(true)
      resize = new ResizeObserver(() => {
        const w = element.clientWidth
        const h = element.clientHeight
        if (w <= 0 || h <= 0) return
        if (Math.abs(w - lastSize.w) < 4 && Math.abs(h - lastSize.h) < 4) return
        lastSize = { w, h }
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => {
          if (alive && element.clientWidth > 0 && element.clientHeight > 0) void instance.fit()
        })
      })
      resize.observe(element)
    }).catch(() => { if (alive) setStatus(copy.mapUnavailable) })
    return () => {
      alive = false
      resize?.disconnect()
      cancelAnimationFrame(frame)
      map.current?.destroy()
      map.current = null
      element.replaceChildren()
    }
  }, [paper.mindmap_markdown, paper.mindmap_zh, paper.sections, paper.title, theme, copy])

  function toggleAll(fold: 0 | 1) {
    const root = rootRef.current
    const instance = map.current
    if (!root || !instance) return
    const walk = (node: any, depth = 0) => {
      if (depth >= 1) {
        node.payload = { ...(node.payload || {}), fold }
      }
      node.children?.forEach((c: any) => walk(c, depth + 1))
    }
    walk(root, 0)
    void instance.setData(root).then(() => instance.fit())
  }

  return <div className={'map-stage map-mode-' + mapMode + (panning ? ' panning' : '')}>
    <svg ref={svg} className="map-svg" aria-label={copy.logicMap}
      style={{ opacity: ready ? 1 : 0, transition: 'opacity 140ms ease' }}
      onPointerDown={event => {
        dragOrigin.current = { x: event.clientX, y: event.clientY }
        setPanning(true)
      }}
      onPointerUp={event => {
        setPanning(false)
        const origin = dragOrigin.current
        dragOrigin.current = null
        if (!origin) return
        // Only jump to section if user clicked (moved < 5px), NOT after panning!
        if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 5) {
          const id = (event.target as Element).closest<HTMLElement>('[data-section]')?.dataset.section
          if (id) jump(id)
        }
      }}
      onPointerLeave={() => { setPanning(false) }}
    />
    {status && <p className="map-message">{status}</p>}
    <div className="map-tools" aria-label={copy.logicMap}>
      <button type="button" title={copy.zoomOut} aria-label={copy.zoomOut} onClick={() => void map.current?.rescale(.8)}><Minus size={14} /></button>
      <button type="button" title={copy.fitMap} aria-label={copy.fitMap} onClick={() => void map.current?.fit()}><Maximize size={14} /></button>
      <button type="button" title={copy.zoomIn} aria-label={copy.zoomIn} onClick={() => void map.current?.rescale(1.25)}><Plus size={14} /></button>
      <button type="button" title={copy.expandAll} aria-label={copy.expandAll} onClick={() => toggleAll(0)}><ChevronsUpDown size={14} /></button>
      <button type="button" title={copy.collapseAll} aria-label={copy.collapseAll} onClick={() => toggleAll(1)}><ChevronsDownUp size={14} /></button>
      {hasZh && <span className="map-lang-toggle" role="group" aria-label="Mindmap language">
        {([['both', '双语'], ['orig', '原文'], ['zh', '中文']] as const).map(([key, text]) => (
          <button key={key} type="button" className={mapMode === key ? 'active' : ''}
            aria-pressed={mapMode === key} onClick={() => {
              setMapMode(key)
              requestAnimationFrame(() => void map.current?.fit())
            }}>{text}</button>
        ))}
      </span>}
    </div>
  </div>
}
