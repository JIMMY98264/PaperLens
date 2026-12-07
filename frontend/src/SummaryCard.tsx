import { useState } from 'react'
import { BookOpenText, ChevronDown, RefreshCw, Settings, Sparkles } from 'lucide-react'
import type { Copy } from './i18n'
import type { PaperSummary } from './types'

export type SummaryState = {
  data?: PaperSummary | null; pending: boolean; issue?: string; needsSettings: boolean; staticMode: boolean
  regenerate: () => void; configure: () => void; openWalkthrough?: () => void
}

export function summaryMarkdown(data: PaperSummary | null | undefined, copy: Copy) {
  if (!data) return ''
  const fields = [[copy.summaryTldr, data.tldr], [copy.summaryBackground, data.background],
    [copy.summaryMethods, data.method_points.map(point => '- ' + point).join('\n')], [copy.summaryResults, data.results]]
  return '## ' + (data.source === 'llm' ? copy.summaryAi : copy.summaryOffline) + '\n\n'
    + fields.filter(([, text]) => text.trim()).map(([label, text]) => '### ' + label + '\n\n' + text).join('\n\n') + '\n\n'
}

export default function SummaryCard({ copy, state }: { copy: Copy; state: SummaryState }) {
  const [collapsed, setCollapsed] = useState(true)
  const data = state.data
  const hasContent = !!(data?.tldr || data?.background || data?.method_points.length || data?.results)
  const heading = hasContent && data?.source === 'offline' ? copy.summaryOffline : copy.summaryAi

  return <section className={'summary-card' + (collapsed ? ' collapsed' : '')} aria-label={heading}>
    <div className="summary-header" onClick={() => setCollapsed(value => !value)}>
      <h2><Sparkles size={14} />{heading}</h2>
      {collapsed && data?.tldr && <p className="summary-preview">{data.tldr}</p>}
      <div className="summary-controls" onClick={e => e.stopPropagation()}>
        {state.openWalkthrough && <button type="button" className="filter-pill summary-walkthrough-btn"
          title={copy.walkthroughTitle} onClick={state.openWalkthrough}>
          <BookOpenText size={12} />{copy.openWalkthrough}
        </button>}
        {!state.staticMode && !state.needsSettings && <button type="button" className="icon-button mini-icon"
          title={hasContent ? copy.summaryRegenerate : copy.summaryGenerate}
          aria-label={hasContent ? copy.summaryRegenerate : copy.summaryGenerate}
          disabled={state.pending} onClick={state.regenerate}><RefreshCw size={13} /></button>}
        <button type="button" className="icon-button mini-icon" aria-expanded={!collapsed}
          title={collapsed ? copy.summaryExpand : copy.summaryCollapse}
          aria-label={collapsed ? copy.summaryExpand : copy.summaryCollapse} onClick={() => setCollapsed(value => !value)}>
          <ChevronDown size={15} className={collapsed ? '' : 'summary-chevron-up'} />
        </button>
      </div>
    </div>
    {!collapsed && <div className="summary-body">
      {state.pending && !hasContent ? <div className="summary-loading" role="status">
        <span>{copy.summaryLoading}</span><i /><i />
      </div> : <>
        {state.needsSettings && !state.staticMode && <div className="summary-config-line">
          <span>{copy.summaryConfigureHint}</span><button type="button" className="button small" onClick={state.configure}>
            <Settings size={13} />{copy.summaryConfigure}
          </button>
        </div>}
        {state.pending && hasContent && <p className="summary-status" role="status">{copy.summaryLoading}</p>}
        {state.issue && <p className="summary-status" role="status">{state.issue}</p>}
        {data?.tldr && <div className="summary-tldr"><span>{copy.summaryTldr}</span><p>{data.tldr}</p></div>}
        {!!(data?.background || data?.method_points.length || data?.results) && <dl className="summary-details">
          {data?.background && <div><dt>{copy.summaryBackground}</dt><dd>{data.background}</dd></div>}
          {!!data?.method_points.length && <div><dt>{copy.summaryMethods}</dt><dd>
            <ul>{data.method_points.map((point, index) => <li key={index}>{point}</li>)}</ul>
          </dd></div>}
          {data?.results && <div><dt>{copy.summaryResults}</dt><dd>{data.results}</dd></div>}
        </dl>}
      </>}
    </div>}
  </section>
}
