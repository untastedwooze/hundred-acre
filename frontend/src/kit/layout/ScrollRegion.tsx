import type { ReactNode } from 'react'

/** Lets wide content (a table) scroll sideways inside itself, so the page never scrolls horizontally. */
export default function ScrollRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} tabIndex={0} className="scroll-region">
      {children}
    </div>
  )
}
