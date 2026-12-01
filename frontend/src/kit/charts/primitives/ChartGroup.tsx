import { useMemo, useState, type ReactNode } from 'react'
import { GroupContext, type TimeRange } from './chartGroupContext'

/**
 * A page-level chart group. Member charts (those given `linked`) share one crosshair and one time range,
 * so hovering or zooming one moves the others. Charts outside a group, or not `linked`, stay independent.
 */
export function ChartGroup({ children }: { children: ReactNode }) {
  const [crosshair, setCrosshair] = useState<number | null>(null)
  const [timeRange, setTimeRange] = useState<TimeRange | null>(null)
  const value = useMemo(() => ({ crosshair, setCrosshair, timeRange, setTimeRange }), [crosshair, timeRange])
  return <GroupContext.Provider value={value}>{children}</GroupContext.Provider>
}
