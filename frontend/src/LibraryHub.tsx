import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowRight, BookMarked, Copy, Download, RefreshCw, Search, Sparkles, Tag, Upload, X,
} from 'lucide-react'
import type { Copy as CopyDict } from './i18n'
import { api, jsonPost } from './types'
import type { LLMSettings, PaperItem, PaperMetadata } from './types'

type HubTab = 'tags' | 'search' | 'zotero'

type SearchHit = {
  id: string
  paper_id: string
  paper_title: string
  tags: string[]
  kind: string
  section_id: string
  section_title: string
  paragraph_id: string
  page: number
  snippet: string
  score: number
  reason: string
}

type SearchResult = {
  query: string
  mode: 'semantic' | 'offline'
  expanded_terms?: string[]
  answer: string | null
  hits: SearchHit[]
  searched_papers: number
}

type ZoteroSyncResult = {
  ok: boolean
  direction: string
  pulled: number
  pushed: number
  created: number
  updated_ids: string[]
  remote_arxiv_candidates: { title: string; arxiv_id: string; zotero_key: string }[]
}

function savedZotero() {
  try {
    const raw = JSON.parse(localStorage.getItem('paperlens.zotero') || '{}')
    return {
      user_id: typeof raw.user_id === 'string' ? raw.user_id : '',
      api_key: typeof raw.api_key === 'string' ? raw.api_key : '',
      library_type: raw.library_type === 'groups' ? 'groups' as const : 'users' as const,
    }
  } catch {
    return { user_id: '', api_key: '', library_type: 'users' as const }
  }
}

export default function LibraryHub({
  copy,
  library,
  currentPaperId,
  settings,
  pageLabel,
  onRefreshLibrary,
  onOpenPaper,
  onJumpHit,
  onImportArxiv,
  onNotice,
}: {
  copy: CopyDict
  library: PaperItem[]
  currentPaperId: string
  settings: LLMSettings
  pageLabel: (page: number) => string
  onRefreshLibrary: () => Promise<void>
  onOpenPaper: (paperId: string) => void
  onJumpHit: (hit: { paper_id: string; page: number; section_id: string; paragraph_id: string }) => void
  onImportArxiv: (arxivId: string) => Promise<void>
  onNotice: (msg: string) => void
}) {
  const [tab, setTab] = useState<HubTab>('tags')
  const [filterTag, setFilterTag] = useState<string>('')
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({})
  const [editingMetaId, setEditingMetaId] = useState<string>('')
  const [metaDraft, setMetaDraft] = useState<PaperMetadata | null>(null)
  const [busy, setBusy] = useState(false)
  const [statusError, setStatusError] = useState('')

  // Cross-paper search state
  const [query, setQuery] = useState('')
  const [searchTags, setSearchTags] = useState<string[]>([])
  const [searching, setSearching] = useState(false)
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null)

  // BibTeX & Zotero state
  const [bibtexInput, setBibtexInput] = useState('')
  const [bibtexReport, setBibtexReport] = useState('')
  const [zotero, setZotero] = useState(savedZotero)
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<ZoteroSyncResult | null>(null)

  const allTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of library) {
      for (const t of item.tags || []) counts.set(t, (counts.get(t) || 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [library])

  const filteredPapers = useMemo(
    () => !filterTag ? library : library.filter(item => (item.tags || []).includes(filterTag)),
    [library, filterTag],
  )

  async function savePaperTags(paperId: string, nextTags: string[]) {
    setBusy(true)
    setStatusError('')
    try {
      await api('/' + paperId + '/library', { ...jsonPost({ tags: nextTags }), method: 'PATCH' })
      await onRefreshLibrary()
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : copy.researchError)
    } finally {
      setBusy(false)
    }
  }

  async function savePaperMetadata(paperId: string, meta: PaperMetadata) {
    setBusy(true)
    setStatusError('')
    try {
      await api('/' + paperId + '/library', { ...jsonPost({ metadata: meta }), method: 'PATCH' })
      await onRefreshLibrary()
      setEditingMetaId('')
      setMetaDraft(null)
      onNotice(copy.notesSaved)
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : copy.researchError)
    } finally {
      setBusy(false)
    }
  }

  async function copyPaperBibtex(paperId: string) {
    try {
      const response = await fetch('/api/papers/' + paperId + '/export/bibtex')
      if (!response.ok) throw new Error()
      const text = await response.text()
      await navigator.clipboard.writeText(text)
      onNotice(copy.bibtexCopied)
    } catch {
      setStatusError(copy.clipboardFailed)
    }
  }

  function downloadBibtex(url: string) {
    const link = document.createElement('a')
    link.href = url
    link.download = ''
    link.click()
  }

  async function runCrossSearch(event: FormEvent) {
    event.preventDefault()
    if (!query.trim()) return
    setSearching(true)
    setStatusError('')
    try {
      const res = await api<SearchResult>('/search', jsonPost({
        query: query.trim(),
        tags: searchTags,
        limit: 12,
        semantic: true,
        settings,
      }))
      setSearchResult(res)
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : copy.researchError)
    } finally {
      setSearching(false)
    }
  }

  async function runBibtexImport() {
    if (!bibtexInput.trim()) return
    setBusy(true)
    setStatusError('')
    setBibtexReport('')
    try {
      const res = await api<{ parsed: number; updated: number; unmatched_titles: string[] }>('/import/bibtex',
        jsonPost({ bibtex: bibtexInput }))
      await onRefreshLibrary()
      setBibtexReport(`已解析 ${res.parsed} 条 BibTeX，成功合并更新 ${res.updated} 篇文献` +
        (res.unmatched_titles.length ? `（未匹配 ${res.unmatched_titles.length} 条）` : '。'))
      setBibtexInput('')
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : copy.researchError)
    } finally {
      setBusy(false)
    }
  }

  async function runZoteroSync(direction: 'both' | 'pull' | 'push') {
    if (!zotero.user_id.trim() || !zotero.api_key.trim()) {
      setStatusError('请先填写 Zotero User/Group ID 和 API Key。')
      return
    }
    localStorage.setItem('paperlens.zotero', JSON.stringify(zotero))
    setSyncing(true)
    setStatusError('')
    setSyncResult(null)
    try {
      const res = await api<ZoteroSyncResult>('/zotero/sync', jsonPost({
        user_id: zotero.user_id.trim(),
        api_key: zotero.api_key.trim(),
        library_type: zotero.library_type,
        direction,
      }))
      setSyncResult(res)
      await onRefreshLibrary()
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : copy.researchError)
    } finally {
      setSyncing(false)
    }
  }

  return <div className="library-hub">
    <div className="segmented library-hub-tabs" role="tablist">
      <button type="button" className={tab === 'tags' ? 'active' : ''} onClick={() => setTab('tags')}>
        <Tag size={14} />{copy.libraryTabTags} ({library.length})
      </button>
      <button type="button" className={tab === 'search' ? 'active' : ''} onClick={() => setTab('search')}>
        <Search size={14} />{copy.libraryTabSearch}
      </button>
      <button type="button" className={tab === 'zotero' ? 'active' : ''} onClick={() => setTab('zotero')}>
        <BookMarked size={14} />{copy.libraryTabZotero}
      </button>
    </div>

    {statusError && <p className="annotation-error" role="alert">{statusError}</p>}

    {tab === 'tags' && <div className="hub-section">
      <div className="hub-tag-bar">
        <button type="button" className={'filter-pill' + (!filterTag ? ' active' : '')} onClick={() => setFilterTag('')}>
          {copy.all} ({library.length})
        </button>
        {allTags.map(([t, count]) => (
          <button type="button" key={t} className={'filter-pill' + (filterTag === t ? ' active' : '')}
            onClick={() => setFilterTag(current => current === t ? '' : t)}>
            #{t} ({count})
          </button>
        ))}
        <button type="button" className="button small hub-bib-all"
          onClick={() => downloadBibtex('/api/papers/export/bibtex' + (filterTag ? '?tag=' + encodeURIComponent(filterTag) : ''))}>
          <Download size={13} />{copy.bibtexExportAll}
        </button>
      </div>

      <div className="hub-paper-list">
        {filteredPapers.map(item => {
          const meta = item.metadata
          const isEditing = editingMetaId === item.paper_id && metaDraft
          return <article className={'hub-paper-card' + (item.paper_id === currentPaperId ? ' current' : '')} key={item.paper_id}>
            <div className="hub-paper-head">
              <div>
                <strong>{item.title}</strong>
                <small>
                  {item.page_count} {copy.pagesUnit}
                  {meta?.year ? ` · ${meta.year}` : ''}
                  {meta?.venue ? ` · ${meta.venue}` : ''}
                  {meta?.arxiv_id ? ` · arXiv:${meta.arxiv_id}` : ''}
                  {meta?.zotero_key ? ' · Zotero ✓' : ''}
                  {item.annotation_count ? ` · ${item.annotation_count} 条批注` : ''}
                </small>
              </div>
              <div className="hub-paper-actions">
                <button type="button" className="button small" onClick={() => void copyPaperBibtex(item.paper_id)} title="Copy BibTeX">
                  <Copy size={12} />BibTeX
                </button>
                <button type="button" className="button small" onClick={() => {
                  if (isEditing) { setEditingMetaId(''); setMetaDraft(null) }
                  else {
                    setEditingMetaId(item.paper_id)
                    setMetaDraft(meta || { authors: [], year: '', venue: '', doi: '', arxiv_id: '', url: '', zotero_key: '', zotero_version: 0, bibtex_key: '' })
                  }
                }}>元信息</button>
                <button type="button" className="button small primary" onClick={() => onOpenPaper(item.paper_id)}>
                  打开<ArrowRight size={12} />
                </button>
              </div>
            </div>

            <div className="hub-tags-row">
              {(item.tags || []).map(tag => (
                <span className="hub-tag-chip" key={tag}>
                  #{tag}
                  <button type="button" aria-label={'Remove ' + tag} disabled={busy}
                    onClick={() => void savePaperTags(item.paper_id, (item.tags || []).filter(t => t !== tag))}>
                    <X size={11} />
                  </button>
                </span>
              ))}
              <form className="hub-tag-form" onSubmit={event => {
                event.preventDefault()
                const value = (tagDrafts[item.paper_id] || '').trim()
                if (!value) return
                setTagDrafts(prev => ({ ...prev, [item.paper_id]: '' }))
                void savePaperTags(item.paper_id, [...(item.tags || []), value])
              }}>
                <input
                  value={tagDrafts[item.paper_id] || ''}
                  placeholder={copy.addTagPlaceholder}
                  maxLength={32}
                  disabled={busy}
                  onChange={event => setTagDrafts(prev => ({ ...prev, [item.paper_id]: event.target.value }))}
                />
              </form>
            </div>

            {isEditing && <form className="hub-meta-form" onSubmit={event => {
              event.preventDefault()
              void savePaperMetadata(item.paper_id, metaDraft)
            }}>
              <label>作者（逗号分隔）<input value={metaDraft.authors.join(', ')}
                onChange={e => setMetaDraft({ ...metaDraft, authors: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} /></label>
              <label>年份<input value={metaDraft.year} onChange={e => setMetaDraft({ ...metaDraft, year: e.target.value })} /></label>
              <label>期刊 / 会议<input value={metaDraft.venue} onChange={e => setMetaDraft({ ...metaDraft, venue: e.target.value })} /></label>
              <label>DOI<input value={metaDraft.doi} onChange={e => setMetaDraft({ ...metaDraft, doi: e.target.value })} /></label>
              <label>arXiv ID<input value={metaDraft.arxiv_id} onChange={e => setMetaDraft({ ...metaDraft, arxiv_id: e.target.value })} /></label>
              <div className="hub-meta-actions">
                <button type="button" className="button small" onClick={() => { setEditingMetaId(''); setMetaDraft(null) }}>{copy.cancelAnnotation}</button>
                <button type="submit" className="button small primary" disabled={busy}>{copy.save}</button>
              </div>
            </form>}
          </article>
        })}
      </div>
    </div>}

    {tab === 'search' && <div className="hub-section">
      <form className="hub-search-form" onSubmit={event => void runCrossSearch(event)}>
        <input autoFocus value={query} placeholder={copy.crossSearchPlaceholder}
          onChange={event => setQuery(event.target.value)} />
        <button type="submit" className="button primary" disabled={searching || !query.trim()}>
          <Sparkles size={14} />{searching ? copy.researchWorking : copy.crossSearchBtn}
        </button>
      </form>
      {allTags.length > 0 && <div className="hub-tag-bar">
        {allTags.map(([t]) => {
          const active = searchTags.includes(t)
          return <button type="button" key={t} className={'filter-pill' + (active ? ' active' : '')}
            onClick={() => setSearchTags(prev => active ? prev.filter(x => x !== t) : [...prev, t])}>#{t}</button>
        })}
      </div>}

      {!searchResult ? <p className="annotation-empty">{copy.crossSearchEmpty}</p> : <>
        <div className="hub-search-meta">
          <span className="annotation-tag idea-tag">
            <Sparkles size={11} />{searchResult.mode === 'semantic' ? copy.semanticModeLabel : copy.offlineModeLabel}
          </span>
          <small>已检索 {searchResult.searched_papers} 篇文献 · 命中 {searchResult.hits.length} 条</small>
        </div>
        {searchResult.answer && <div className="hub-synthesis-card">
          <strong>跨文献综合结论</strong>
          <p>{searchResult.answer}</p>
        </div>}
        <div className="hub-hit-list">
          {searchResult.hits.map(hit => (
            <article className="hub-hit-card" key={hit.id}>
              <header>
                <strong>{hit.paper_title}</strong>
                <button type="button" className="evidence-badge" onClick={() => onJumpHit(hit)}>
                  {pageLabel(hit.page)} · {copy.openAndJump}
                </button>
              </header>
              <small>{hit.section_title}{hit.tags.length ? ' · ' + hit.tags.map(t => '#' + t).join(' ') : ''}</small>
              {hit.reason && <p className="hub-hit-reason">{hit.reason}</p>}
              <blockquote>{hit.snippet}</blockquote>
            </article>
          ))}
          {!searchResult.hits.length && <p className="annotation-empty">{copy.crossSearchNoHits}</p>}
        </div>
      </>}
    </div>}

    {tab === 'zotero' && <div className="hub-section hub-zotero-grid">
      <section className="hub-subcard">
        <h3>BibTeX 引用导出与导入</h3>
        <div className="hub-paper-actions">
          <button type="button" className="button primary small" onClick={() => downloadBibtex('/api/papers/export/bibtex')}>
            <Download size={13} />{copy.bibtexExportAll}
          </button>
          {currentPaperId && <button type="button" className="button small" onClick={() => downloadBibtex('/api/papers/' + currentPaperId + '/export/bibtex')}>
            <Download size={13} />{copy.exportBibtex}
          </button>}
          {currentPaperId && <button type="button" className="button small" onClick={() => void copyPaperBibtex(currentPaperId)}>
            <Copy size={13} />复制当前 BibTeX
          </button>}
        </div>
        <label className="hub-field">{copy.bibtexImportTitle}
          <textarea rows={4} value={bibtexInput} placeholder="@inproceedings{vaswani2017attention, title={Attention Is All You Need}, ...}"
            onChange={e => setBibtexInput(e.target.value)} />
        </label>
        <button type="button" className="button small" disabled={busy || !bibtexInput.trim()} onClick={() => void runBibtexImport()}>
          <Upload size={13} />{copy.bibtexImportBtn}
        </button>
        {bibtexReport && <p className="provider-test-result" role="status">{bibtexReport}</p>}
      </section>

      <section className="hub-subcard">
        <h3>Zotero Web API v3 双向同步</h3>
        <p className="research-muted">支持同步 Zotero 标签、文献元信息（作者/年份/期刊/DOI）及 PaperLens 精读笔记子条目。凭据仅保存在本机浏览器。</p>
        <div className="hub-zotero-fields">
          <label>{copy.zoteroUserId}
            <input placeholder="例如 12345678" value={zotero.user_id}
              onChange={e => setZotero(prev => ({ ...prev, user_id: e.target.value }))} />
          </label>
          <label>库类型
            <select value={zotero.library_type}
              onChange={e => setZotero(prev => ({ ...prev, library_type: e.target.value as 'users' | 'groups' }))}>
              <option value="users">个人文献库 (User)</option>
              <option value="groups">群组文献库 (Group)</option>
            </select>
          </label>
        </div>
        <label className="hub-field">{copy.zoteroApiKey}
          <input type="password" autoComplete="off" value={zotero.api_key}
            onChange={e => setZotero(prev => ({ ...prev, api_key: e.target.value }))} />
        </label>
        <div className="hub-paper-actions">
          <button type="button" className="button primary small" disabled={syncing} onClick={() => void runZoteroSync('both')}>
            <RefreshCw size={13} className={syncing ? 'spin' : ''} />{copy.zoteroSyncBoth}
          </button>
          <button type="button" className="button small" disabled={syncing} onClick={() => void runZoteroSync('pull')}>
            {copy.zoteroPullOnly}
          </button>
          <button type="button" className="button small" disabled={syncing} onClick={() => void runZoteroSync('push')}>
            {copy.zoteroPushOnly}
          </button>
        </div>
        {syncResult && <div className="provider-test-result" role="status">
          <p>同步完成：从 Zotero 拉取更新 {syncResult.pulled} 篇 · 推送至 Zotero {syncResult.pushed} 篇（其中新建 {syncResult.created} 篇）。</p>
          {syncResult.remote_arxiv_candidates.length > 0 && <div className="hub-arxiv-candidates">
            <strong>Zotero 中发现可一键导入的 arXiv 论文：</strong>
            {syncResult.remote_arxiv_candidates.map(item => (
              <div className="hub-candidate-row" key={item.zotero_key}>
                <span>{item.title} ({item.arxiv_id})</span>
                <button type="button" className="button small" onClick={() => void onImportArxiv(item.arxiv_id)}>导入</button>
              </div>
            ))}
          </div>}
        </div>}
      </section>
    </div>}
  </div>
}
