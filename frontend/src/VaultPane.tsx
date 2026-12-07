import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen, FolderPlus, Network } from 'lucide-react'
import type { Copy } from './i18n'
import { api, jsonPost, staticDemo } from './types'
import type { PaperItem } from './types'

export default function VaultPane({
  copy,
  library,
  currentPaperId,
  onSelectPaper,
  onOpenGraph,
  onRefreshLibrary,
}: {
  copy: Copy
  library: PaperItem[]
  currentPaperId: string
  onSelectPaper: (id: string) => void
  onOpenGraph: () => void
  onRefreshLibrary: () => Promise<void>
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [customFolders, setCustomFolders] = useState<string[]>([])
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [folderInput, setFolderInput] = useState('')
  const [movingId, setMovingId] = useState('')
  const [busy, setBusy] = useState(false)

  const folders = useMemo(() => {
    const names = new Set<string>(customFolders)
    for (const item of library) {
      if (item.folder?.trim()) names.add(item.folder.trim())
    }
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [library, customFolders])

  const grouped = useMemo(() => {
    const map = new Map<string, PaperItem[]>()
    for (const f of folders) map.set(f, [])
    map.set('', [])
    for (const item of library) {
      const key = item.folder?.trim() || ''
      map.set(key, [...(map.get(key) || []), item])
    }
    return map
  }, [library, folders])

  function toggleFolder(name: string) {
    setCollapsed(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  async function movePaper(paperId: string, folder: string) {
    setBusy(true)
    try {
      await api('/' + paperId + '/library', { ...jsonPost({ folder }), method: 'PATCH' })
      await onRefreshLibrary()
      setMovingId('')
    } finally {
      setBusy(false)
    }
  }

  function renderPaperRow(item: PaperItem) {
    const isCurrent = item.paper_id === currentPaperId
    const linkCount = item.links?.length || 0
    return <div className={'vault-file-row' + (isCurrent ? ' active' : '')} key={item.paper_id}>
      <button type="button" className="vault-file-btn" onClick={() => onSelectPaper(item.paper_id)} title={item.title}>
        <FileText size={13} />
        <span className="vault-file-title">{item.title}</span>
        {linkCount > 0 && <small className="vault-link-pill">{linkCount}</small>}
      </button>
      {!staticDemo && (
        movingId === item.paper_id ? (
          <select className="vault-move-select" autoFocus aria-label={copy.vaultMoveFolder} disabled={busy}
            value={item.folder || ''} onBlur={() => setMovingId('')}
            onChange={event => void movePaper(item.paper_id, event.target.value)}>
            <option value="">{copy.vaultRoot}</option>
            {folders.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        ) : (
          <button type="button" className="vault-move-trigger" title={copy.vaultMoveFolder}
            aria-label={copy.vaultMoveFolder} onClick={() => setMovingId(item.paper_id)}>
            <Folder size={12} />
          </button>
        )
      )}
    </div>
  }

  return <div className="vault-pane">
    <div className="vault-toolbar">
      {!staticDemo && <button type="button" className="button small" onClick={() => setCreatingFolder(v => !v)}>
        <FolderPlus size={13} />{copy.vaultNewFolder}
      </button>}
      <button type="button" className="button small primary vault-graph-btn" onClick={onOpenGraph}>
        <Network size={13} />{copy.graphView}
      </button>
    </div>

    {creatingFolder && <form className="vault-new-folder" onSubmit={event => {
      event.preventDefault()
      const cleaned = folderInput.trim().replace(/^\/+|\/+$/g, '')
      if (!cleaned) return
      setCustomFolders(prev => prev.includes(cleaned) ? prev : [...prev, cleaned])
      setFolderInput('')
      setCreatingFolder(false)
    }}>
      <input autoFocus value={folderInput} placeholder={copy.vaultFolderPlaceholder} maxLength={60}
        onChange={e => setFolderInput(e.target.value)} />
      <button type="submit" className="button small primary">{copy.save}</button>
    </form>}

    <div className="vault-tree">
      {folders.map(folder => {
        const items = grouped.get(folder) || []
        const isClosed = collapsed.has(folder)
        return <div className="vault-folder-group" key={folder}>
          <button type="button" className="vault-folder-head" onClick={() => toggleFolder(folder)}>
            {isClosed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            {isClosed ? <Folder size={13} /> : <FolderOpen size={13} />}
            <span>{folder}</span>
            <small>{items.length}</small>
          </button>
          {!isClosed && <div className="vault-folder-children">
            {items.map(renderPaperRow)}
            {!items.length && <p className="vault-empty-folder">空目录（点击论文右侧文件夹图标移入）</p>}
          </div>}
        </div>
      })}

      <div className="vault-folder-group">
        {folders.length > 0 && <button type="button" className="vault-folder-head muted" onClick={() => toggleFolder('__root__')}>
          {collapsed.has('__root__') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <Folder size={13} />
          <span>{copy.vaultRoot}</span>
          <small>{(grouped.get('') || []).length}</small>
        </button>}
        {!collapsed.has('__root__') && <div className={folders.length > 0 ? 'vault-folder-children' : ''}>
          {(grouped.get('') || []).map(renderPaperRow)}
        </div>}
      </div>
    </div>
  </div>
}
