import type { Theme } from '../tokens.ts'
import { shared } from './shared.ts'

export const dark: Theme = {
  ...shared,
  id: 'dark',
  label: 'Dark',
  scheme: 'dark',
  tone: {
    gain: '#4ade80',
    loss: '#f87171',
    neutral: '#94a3b8',
    accent: '#c084fc',
    warning: '#fbbf24',
    muted: '#8b93a1',
  },
  series: ['#60a5fa', '#fb923c', '#4ade80', '#c084fc', '#2dd4bf', '#f472b6', '#facc15', '#94a3b8'],
  sequential: ['#1e3a8a', '#1d4ed8', '#3b82f6', '#93c5fd', '#dbeafe'],
  chart: {
    grid: '#2e303a',
    axis: '#6b7280',
    axisLabel: '#9ca3af',
    crosshair: '#9ca3af',
    tooltipBg: '#f3f4f6',
    tooltipText: '#16171d',
  },
  surface: { bg: '#16171d', raised: '#1f2028', border: '#2e303a' },
  text: { body: '#9ca3af', heading: '#f3f4f6' },
}
