import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, ExternalLink, Plus, Trash2 } from 'lucide-react'
import type { Copy } from './i18n'
import { api, jsonPost, staticDemo } from './types'

type GraphNode = {
  id: string
  title: string
  folder: string
  tags: string[]
  page_count: number
  annotation_count: number
  degree: number
}

type GraphEdge = {
  source: string
  target: string
  label: string
  kind: 'manual' | 'wikilink' | 'citation'
}

type GraphResponse = {
  nodes: GraphNode[]
  edges: GraphEdge[]
  folders: string[]
}

const WIDTH = 760
const HEIGHT = 430

function initialLayout(nodes: GraphNode[], edges: GraphEdge[]): Record<string, { x: number; y: number }> {
  const pos: Record<string, { x: number; y: number }> = {}
  const n = nodes.length
  const cx = WIDTH / 2
  const cy = HEIGHT / 2
  const radius = Math.min(WIDTH, HEIGHT) * 0.34
  nodes.forEach((node, idx) => {
    const angle = (2 * Math.PI * idx) / Math.max(1, n) - Math.PI / 2
    pos[node.id] = {
      x: n === 1 ? cx : cx + Math.cos(angle) * radius,
      y: n === 1 ? cy : cy + Math.sin(angle) * radius,
    }
  })
  // Lightweight deterministic spring relaxation so connected papers cluster naturally.
  for (let iter = 0; iter < 45; iter++) {
    const force: Record<string, { fx: number; fy: number }> = {}
    for (const node of nodes) force[node.id] = { fx: 0, fy: 0 }
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = pos[nodes[i].id], b = pos[nodes[j].id]
        const dx = b.x - a.x || 0.5
        const dy = b.y - a.y || 0.5
        const dist = Math.max(28, Math.hypot(dx, dy))
        const repulse = 4200 / (dist * dist)
        force[nodes[i].id].fx -= (dx / dist) * repulse
        force[nodes[i].id].fy -= (dy / dist) * repulse
        force[nodes[j].id].fx += (dx / dist) * repulse
        force[nodes[j].id].fy += (dy / dist) * repulse
      }
    }
    for (const edge of edges) {
      const a = pos[edge.source], b = pos[edge.target]
      if (!a || !b) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.max(1, Math.hypot(dx, dy))
      const pull = (dist - 150) * 0.045
      force[edge.source].fx += (dx / dist) * pull
      force[edge.source].fy += (dy / dist) * pull
      force[edge.target].fx -= (dx / dist) * pull
      force[edge.target].fy -= (dy / dist) * pull
    }
    for (const node of nodes) {
      const p = pos[node.id], f = force[node.id]
      f.fx += (cx - p.x) * 0.015
      f.fy += (cy - p.y) * 0.015
      p.x = Math.max(66, Math.min(WIDTH - 66, p.x + Math.max(-18, Math.min(18, f.fx))))
      p.y = Math.max(48, Math.min(HEIGHT - 48, p.y + Math.max(-18, Math.min(18, f.fy))))
    }
  }
  return pos
}

export default function PaperGraph({
  copy,
  currentPaperId,
  onOpenPaper,
  onRefreshLibrary,
}: {
  copy: Copy
  currentPaperId: string
  onOpenPaper: (id: string) => void
  onRefreshLibrary: () => Promise<void>
}) {
  const [graph, setGraph] = useState<GraphResponse | null>(null)
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [selectedId, setSelectedId] = useState(currentPaperId)
  const [hoveredId, setHoveredId] = useState('')
  const [sourceId, setSourceId] = useState(currentPaperId)
  const [targetId, setTargetId] = useState('')
  const [relation, setRelation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dragging = useRef<{ id: string; moved: boolean } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const loadGraph = useCallback(async () => {
    try {
      const data = await api<GraphResponse>('/graph')
      setGraph(data)
      setPositions(prev => {
        const fresh = initialLayout(data.nodes, data.edges)
        const merged: Record<string, { x: number; y: number }> = {}
        for (const node of data.nodes) merged[node.id] = prev[node.id] || fresh[node.id]
        return merged
      })
      if (!sourceId && data.nodes[0]) setSourceId(data.nodes[0].id)
      const firstOther = data.nodes.find(n => n.id !== (sourceId || currentPaperId))
      if (!targetId && firstOther) setTargetId(firstOther.id)
    } catch {
      setError(copy.researchError)
    }
  }, [copy.researchError, currentPaperId, sourceId, targetId])

  useEffect(() => {
    void loadGraph()
  }, [loadGraph])

  const focusId = hoveredId || selectedId
  const neighbors = useMemo(() => {
    const set = new Set<string>()
    if (!focusId || !graph) return set
    set.add(focusId)
    for (const e of graph.edges) {
      if (e.source === focusId) set.add(e.target)
      if (e.target === focusId) set.add(e.source)
    }
    return set
  }, [focusId, graph])

  function svgPoint(clientX: number, clientY: number) {
    const el = svgRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    return {
      x: Math.max(40, Math.min(WIDTH - 40, ((clientX - rect.left) / rect.width) * WIDTH)),
      y: Math.max(36, Math.min(HEIGHT - 36, ((clientY - rect.top) / rect.height) * HEIGHT)),
    }
  }

  async function addLink(event: FormEvent) {
    event.preventDefault()
    if (!sourceId || !targetId || sourceId === targetId) return
    setBusy(true)
    setError('')
    try {
      await api('/' + sourceId + '/links', jsonPost({ target_id: targetId, label: relation.trim() || '关联' }))
      setRelation('')
      await Promise.all([loadGraph(), onRefreshLibrary()])
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.researchError)
    } finally {
      setBusy(false)
    }
  }

  async function removeLink(src: string, dst: string) {
    setBusy(true)
    try {
      await api('/' + src + '/links/' + dst, { method: 'DELETE' })
      await Promise.all([loadGraph(), onRefreshLibrary()])
    } finally {
      setBusy(false)
    }
  }

  if (!graph) return <p className="annotation-empty">{copy.researchWorking}</p>

  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const activeNode = byId.get(selectedId) || graph.nodes[0]

  return <div className="paper-graph-studio">
    {error && <p className="annotation-error" role="alert">{error}</p>}

    <div className="paper-graph-canvas">
      <svg ref={svgRef} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="paper-graph-svg"
        onPointerMove={event => {
          if (!dragging.current) return
          const pt = svgPoint(event.clientX, event.clientY)
          if (!pt) return
          dragging.current.moved = true
          const id = dragging.current.id
          setPositions(prev => ({ ...prev, [id]: pt }))
        }}
        onPointerUp={() => { dragging.current = null }}
        onPointerLeave={() => { dragging.current = null }}>
        <defs>
          <marker id="arrow-manual" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#a882ff" />
          </marker>
          <marker id="arrow-wiki" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#4ade80" />
          </marker>
          <marker id="arrow-cite" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#8a8a96" />
          </marker>
        </defs>

        {graph.edges.map(edge => {
          const a = positions[edge.source]
          const b = positions[edge.target]
          if (!a || !b) return null
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.max(1, Math.hypot(dx, dy))
          const targetNode = byId.get(edge.target)
          const targetR = 7 + Math.min(8, (targetNode?.degree || 0) * 1.6) + 5
          const x2 = b.x - (dx / dist) * targetR
          const y2 = b.y - (dy / dist) * targetR
          const mx = (a.x + x2) / 2
          const my = (a.y + y2) / 2
          const highlighted = !focusId || edge.source === focusId || edge.target === focusId
          const marker = edge.kind === 'manual' ? 'url(#arrow-manual)' : edge.kind === 'wikilink' ? 'url(#arrow-wiki)' : 'url(#arrow-cite)'
          return <g key={edge.source + '->' + edge.target} className={'graph-edge ' + edge.kind + (highlighted ? ' active' : ' dimmed')}>
            <line x1={a.x} y1={a.y} x2={x2} y2={y2} markerEnd={marker} />
            {highlighted && edge.label && <text x={mx} y={my - 5} textAnchor="middle" className="graph-edge-label">{edge.label}</text>}
          </g>
        })}

        {graph.nodes.map(node => {
          const p = positions[node.id]
          if (!p) return null
          const r = 7 + Math.min(8, node.degree * 1.6)
          const isCurrent = node.id === currentPaperId
          const isSelected = node.id === selectedId
          const dimmed = !!focusId && !neighbors.has(node.id)
          const short = node.title.length > 26 ? node.title.slice(0, 25) + '…' : node.title
          return <g key={node.id}
            className={'graph-node' + (isCurrent ? ' current' : '') + (isSelected ? ' selected' : '') + (dimmed ? ' dimmed' : '')}
            transform={`translate(${p.x}, ${p.y})`}
            onPointerDown={event => {
              event.stopPropagation()
              dragging.current = { id: node.id, moved: false }
              setSelectedId(node.id)
              setSourceId(node.id)
            }}
            onDoubleClick={() => onOpenPaper(node.id)}
            onMouseEnter={() => setHoveredId(node.id)}
            onMouseLeave={() => setHoveredId('')}>
            <circle r={r} />
            <text y={r + 14} textAnchor="middle" className="graph-node-label">{short}</text>
          </g>
        })}
      </svg>

      <div className="paper-graph-legend">
        <span><i className="dot manual" />手动有向关联</span>
        <span><i className="dot wiki" />笔记 [[双链]]</span>
        <span><i className="dot cite" />自动识别引用</span>
        <small>拖拽节点调整布局 · 双击节点打开论文</small>
      </div>
    </div>

    <div className="paper-graph-controls">
      {activeNode && <div className="graph-selected-bar">
        <div>
          <strong>{activeNode.title}</strong>
          <small>{activeNode.folder || copy.vaultRoot} · {activeNode.page_count} {copy.pagesUnit} · {activeNode.degree} 条关联</small>
        </div>
        <button type="button" className="button small primary" onClick={() => onOpenPaper(activeNode.id)}>
          <ExternalLink size={13} />{copy.graphOpenPaper}
        </button>
      </div>}

      {!staticDemo && (graph.nodes.length >= 2 ? (
        <form className="graph-link-form" onSubmit={event => void addLink(event)}>
          <select aria-label={copy.graphSource} value={sourceId} onChange={e => setSourceId(e.target.value)}>
            {graph.nodes.map(n => <option key={n.id} value={n.id}>{n.title}</option>)}
          </select>
          <ArrowRight size={15} className="graph-arrow-icon" />
          <select aria-label={copy.graphTarget} value={targetId} onChange={e => setTargetId(e.target.value)}>
            {graph.nodes.filter(n => n.id !== sourceId).map(n => <option key={n.id} value={n.id}>{n.title}</option>)}
          </select>
          <input value={relation} maxLength={40} placeholder={copy.graphRelation} onChange={e => setRelation(e.target.value)} />
          <button type="submit" className="button small primary" disabled={busy || !sourceId || !targetId || sourceId === targetId}>
            <Plus size={13} />{copy.graphAddLink}
          </button>
        </form>
      ) : <p className="annotation-empty">{copy.graphEmpty}</p>)}

      {graph.edges.length > 0 && <div className="graph-edge-list">
        {graph.edges.map(edge => (
          <div className="graph-edge-row" key={edge.source + '->' + edge.target}>
            <span>
              <strong>{byId.get(edge.source)?.title}</strong>
              <em> —[{edge.label || '关联'}]→ </em>
              <strong>{byId.get(edge.target)?.title}</strong>
            </span>
            {edge.kind === 'manual' && !staticDemo && (
              <button type="button" className="icon-button mini-icon" disabled={busy}
                aria-label={copy.deleteAnnotation} onClick={() => void removeLink(edge.source, edge.target)}>
                <Trash2 size={13} />
              </button>
            )}
          </div>
        ))}
      </div>}
    </div>
  </div>
}
