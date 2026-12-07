import { useEffect, useRef } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function MathText({ text }: { text: string }) {
  const target = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let active = true
    import('katex').then(({ default: katex }) => {
      if (active && target.current) katex.render(text, target.current, { displayMode: true, throwOnError: false, trust: false })
    }).catch(() => { if (active && target.current) target.current.textContent = text })
    return () => { active = false }
  }, [text])
  return <span className="formula" ref={target} />
}
