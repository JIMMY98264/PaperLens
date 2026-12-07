import { lazy, Suspense, useMemo } from 'react'
import katex from 'katex'

const Markdown = lazy(() => import('react-markdown'))

const ALLOWED_SVG_TAGS = new Set([
  'svg', 'g', 'path', 'line', 'rect', 'circle', 'ellipse', 'polygon', 'polyline',
  'text', 'tspan', 'defs', 'marker', 'lineargradient', 'radialgradient', 'stop',
  'clippath', 'title', 'desc',
])

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox', 'xmlns', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'fill', 'fill-opacity', 'stroke',
  'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
  'opacity', 'transform', 'font-size', 'font-weight', 'font-family', 'text-anchor',
  'dominant-baseline', 'dx', 'dy', 'id', 'offset', 'stop-color', 'stop-opacity',
  'marker-end', 'marker-start', 'marker-mid', 'markerwidth', 'markerheight',
  'refx', 'refy', 'orient', 'markerunits', 'gradientunits', 'clip-path', 'preserveaspectratio',
])

function sanitizeSvg(raw: string): string | null {
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(raw.trim(), 'image/svg+xml')
    const root = doc.documentElement
    if (!root || root.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null

    const cleanNode = (node: Element) => {
      for (const child of Array.from(node.children)) {
        if (!ALLOWED_SVG_TAGS.has(child.tagName.toLowerCase())) {
          child.remove()
          continue
        }
        cleanNode(child)
      }
      for (const attr of Array.from(node.attributes)) {
        const name = attr.name.toLowerCase()
        const value = attr.value.trim()
        if (!ALLOWED_SVG_ATTRS.has(name) || name.startsWith('on') || /javascript:/i.test(value)) {
          node.removeAttribute(attr.name)
        }
      }
    }

    cleanNode(root)
    if (!root.getAttribute('viewBox')) {
      const w = parseFloat(root.getAttribute('width') || '640') || 640
      const h = parseFloat(root.getAttribute('height') || '260') || 260
      root.setAttribute('viewBox', `0 0 ${w} ${h}`)
    }
    root.removeAttribute('width')
    root.removeAttribute('height')
    return new XMLSerializer().serializeToString(root)
  } catch {
    return null
  }
}

type Segment =
  | { kind: 'markdown'; text: string }
  | { kind: 'svg'; markup: string }
  | { kind: 'math-block'; tex: string }

function splitSegments(source: string): Segment[] {
  const segments: Segment[] = []
  // Match fenced ```svg ... ```, raw <svg ...>...</svg>, or display $$...$$ blocks.
  const pattern = /```svg\s*\r?\n([\s\S]*?)```|(<svg\b[\s\S]*?<\/svg>)|\$\$([\s\S]+?)\$\$/gi
  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(source)) !== null) {
    if (match.index > cursor) {
      const chunk = source.slice(cursor, match.index)
      if (chunk.trim()) segments.push({ kind: 'markdown', text: chunk })
    }
    if (match[1] || match[2]) {
      const safe = sanitizeSvg(match[1] || match[2])
      if (safe) segments.push({ kind: 'svg', markup: safe })
    } else if (match[3]) {
      segments.push({ kind: 'math-block', tex: match[3].trim() })
    }
    cursor = match.index + match[0].length
  }
  if (cursor < source.length) {
    const tail = source.slice(cursor)
    if (tail.trim()) segments.push({ kind: 'markdown', text: tail })
  }
  return segments
}

function renderInlineMath(text: string): string {
  // Replace inline $...$ with KaTeX HTML placeholders handled via a lightweight span parser.
  return text
}

function MathMarkdown({ text }: { text: string }) {
  // Split inline $...$ inside text nodes by rendering Markdown normally and replacing $...$ in text children.
  const renderTextWithMath = (value: string) => {
    const parts = value.split(/((?<!\\)\$(?:[^$\n]|\\\$)+?(?<!\\)\$)/g)
    if (parts.length === 1) return value
    return parts.map((part, idx) => {
      if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
        const tex = part.slice(1, -1)
        const html = katex.renderToString(tex, { throwOnError: false, displayMode: false })
        return <span key={idx} className="walkthrough-inline-math" dangerouslySetInnerHTML={{ __html: html }} />
      }
      return part
    })
  }

  const processChildren = (children: React.ReactNode): React.ReactNode => {
    if (typeof children === 'string') return renderTextWithMath(children)
    if (Array.isArray(children)) return children.map((child, i) => typeof child === 'string'
      ? <span key={i}>{renderTextWithMath(child)}</span>
      : child)
    return children
  }

  return <Suspense fallback={<p>{renderInlineMath(text).slice(0, 120)}…</p>}>
    <Markdown skipHtml components={{
      p: ({ children }) => <p>{processChildren(children)}</p>,
      li: ({ children }) => <li>{processChildren(children)}</li>,
      strong: ({ children }) => <strong>{processChildren(children)}</strong>,
      em: ({ children }) => <em>{processChildren(children)}</em>,
      blockquote: ({ children }) => <blockquote>{processChildren(children)}</blockquote>,
      h2: ({ children }) => <h2>{processChildren(children)}</h2>,
      h3: ({ children }) => <h3>{processChildren(children)}</h3>,
      h4: ({ children }) => <h4>{processChildren(children)}</h4>,
    }}>{text}</Markdown>
  </Suspense>
}

export default function WalkthroughView({ content }: { content: string }) {
  const segments = useMemo(() => splitSegments(content), [content])

  return <div className="walkthrough-prose">
    {segments.map((segment, index) => {
      if (segment.kind === 'svg') {
        return <figure className="walkthrough-svg-wrap" key={index}
          dangerouslySetInnerHTML={{ __html: segment.markup }} />
      }
      if (segment.kind === 'math-block') {
        const html = katex.renderToString(segment.tex, { throwOnError: false, displayMode: true })
        return <div className="walkthrough-math-block" key={index}
          dangerouslySetInnerHTML={{ __html: html }} />
      }
      return <MathMarkdown key={index} text={segment.text} />
    })}
  </div>
}
