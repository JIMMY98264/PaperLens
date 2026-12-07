import { useState } from 'react'
import { Type } from 'lucide-react'
import type { Copy } from './i18n'

const stacks = {
  default: '',
  sans: 'system-ui, "Noto Sans SC", "Microsoft YaHei", sans-serif',
  serif: '"Noto Serif SC", "Songti SC", Georgia, serif',
  mono: '"JetBrains Mono", Consolas, "Noto Sans SC", monospace',
  yahei: '"Microsoft YaHei", "Noto Sans SC", sans-serif',
  custom: '',
}

type Font = keyof typeof stacks
type FontChoice = { preset: Font; custom: string }

export function useReadingFont() {
  const [choice, setChoice] = useState<FontChoice>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('paperlens.readingFont') || 'null')
      if (saved && Object.hasOwn(stacks, saved.preset) && typeof saved.custom === 'string') return saved
    } catch { /* use default for invalid saved preference */ }
    return { preset: 'default', custom: '' }
  })
  function save(next: FontChoice) {
    setChoice(next)
    localStorage.setItem('paperlens.readingFont', JSON.stringify(next))
  }
  const custom = choice.custom.trim()
  const family = choice.preset === 'custom' ? (custom ? JSON.stringify(custom) + ', var(--font-ui)' : '') : stacks[choice.preset]
  return { choice, save, family }
}

export default function ReadingFont({ copy, font }: { copy: Copy; font: ReturnType<typeof useReadingFont> }) {
  const labels = { default: copy.fontDefault, sans: copy.fontSans, serif: copy.fontSerif,
    mono: copy.fontMono, yahei: copy.fontYahei, custom: copy.fontCustom }
  return <details className="reading-font">
    <summary aria-label={copy.readingFont} title={copy.readingFont} className="button small"><Type size={15} /></summary>
    <div className="reading-font-menu">
      <label>{copy.readingFont}<select value={font.choice.preset} onChange={event => font.save({ ...font.choice, preset: event.target.value as Font })}>
        {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {font.choice.preset === 'custom' && <label>{copy.fontCustom}<input value={font.choice.custom} maxLength={100} placeholder={copy.fontCustomHint}
        onChange={event => font.save({ ...font.choice, custom: event.target.value })} /></label>}
    </div>
  </details>
}
