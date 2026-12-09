import Sidebar from '@/components/sidebar'
import TopBar from '@/components/topbar'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen bg-deep">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar />
        <main className="flex-1 min-h-0 overflow-auto bg-bg md:rounded-tl-[28px]">
          {children}
        </main>
      </div>
    </div>
  )
}
