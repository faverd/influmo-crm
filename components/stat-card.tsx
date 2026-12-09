import { cn } from '@/lib/utils'

export const STAT_COLORS = ['#0d9488', '#16a34a', '#2563eb', '#d97706']

export default function StatCard({ label, value, color = STAT_COLORS[0], pct, active, className }: {
  label: string
  value: string | number
  color?: string
  pct?: string
  active?: boolean
  className?: string
}) {
  return (
    <div
      style={{ borderLeftColor: color, backgroundColor: active ? color + '14' : undefined }}
      className={cn('bg-white rounded-md border border-gray-200 border-l-[3px] shadow-sm px-4 py-2.5 min-w-0', className)}
    >
      <div className="flex items-center gap-2">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
        <p className="text-[13px] font-semibold text-gray-800 truncate">{label}</p>
      </div>
      <div className="flex items-center gap-2 mt-1 pl-4">
        <p className="text-lg font-semibold text-gray-700 leading-tight truncate">{value}</p>
        {pct && (
          <span className="text-[11px] font-bold text-white rounded-full px-1.5 py-px" style={{ backgroundColor: color }}>{pct}</span>
        )}
      </div>
    </div>
  )
}
