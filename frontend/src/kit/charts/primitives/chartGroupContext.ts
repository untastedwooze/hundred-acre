import { createContext, useContext } from 'react'

export type TimeRange = readonly [number, number]

export type GroupState = {
  crosshair: number | null
  setCrosshair: (time: number | null) => void
  timeRange: TimeRange | null
  setTimeRange: (range: TimeRange | null) => void
}

export const GroupContext = createContext<GroupState | null>(null)

/** The enclosing group's shared state, or null outside a group. */
export const useChartGroup = () => useContext(GroupContext)
