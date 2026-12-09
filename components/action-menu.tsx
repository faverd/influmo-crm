'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MoreVertical } from 'lucide-react'
import { cn } from '@/lib/utils'

export type MenuAction = {
  label: string
  icon: React.ElementType
  onClick?: () => void
  href?: string
  danger?: boolean
  hidden?: boolean
}

const MENU_W = 224
const ITEM_H = 38

export default function ActionMenu({ actions }: { actions: MenuAction[] }) {
  const items = actions.filter(a => !a.hidden)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  function toggle() {
    if (pos) { setPos(null); return }
    const r = btnRef.current!.getBoundingClientRect()
    const h = items.length * ITEM_H + 12
    const top = window.innerHeight - r.bottom < h + 8 ? Math.max(8, r.top - h - 4) : r.bottom + 4
    setPos({ top, left: Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8)) })
  }

  useEffect(() => {
    if (!pos) return
    const close = () => setPos(null)
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) close()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [pos])

  const itemCls = (danger?: boolean) => cn(
    'w-full flex items-center gap-3 px-3.5 py-2 text-[13px] font-medium text-left transition-colors',
    danger ? 'text-red-600 hover:bg-red-50' : 'text-gray-700 hover:bg-gray-50'
  )

  return (
    <>
      <button ref={btnRef} type="button" onClick={toggle} title="Acciones"
        className="w-8 h-8 inline-flex items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors">
        <MoreVertical size={16} />
      </button>
      {pos && createPortal(
        <div ref={menuRef} style={{ top: pos.top, left: pos.left, width: MENU_W }}
          className="fixed z-[90] bg-white border border-gray-200 rounded-md shadow-xl py-1.5">
          {items.map(a => {
            const inner = (
              <>
                <a.icon size={16} className={a.danger ? 'text-red-500' : 'text-gray-400'} />
                <span>{a.label}</span>
              </>
            )
            return a.href ? (
              <a key={a.label} href={a.href} target="_blank" rel="noopener" onClick={() => setPos(null)} className={itemCls(a.danger)}>{inner}</a>
            ) : (
              <button key={a.label} type="button" className={itemCls(a.danger)}
                onClick={() => { setPos(null); a.onClick?.() }}>{inner}</button>
            )
          })}
        </div>,
        document.body
      )}
    </>
  )
}
