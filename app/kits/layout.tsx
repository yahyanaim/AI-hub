import { Suspense } from 'react'
import { KitsSidebar } from '@/components/kits/KitsSidebar'
import styles from '@/components/kits/kits.module.css'

export default function KitsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`container-page py-5 sm:py-7 ${styles.shell}`}>
      <Suspense>
        <KitsSidebar />
      </Suspense>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
