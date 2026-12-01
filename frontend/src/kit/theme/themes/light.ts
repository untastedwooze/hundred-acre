import type { Theme } from '../tokens.ts'
import { shared } from './shared.ts'

export const light: Theme = {
  ...shared,
  id: 'light',
  label: 'Light',
  scheme: 'light',
  tone: {
    gain: '#15803d',
    loss: '#b91c1c',
    neutral: '#475569',
    accent: '#7e22ce',
    warning: '#a16207',
    muted: '#6b7280',
  },
  series: ['#2563eb', '#c2410c', '#15803d', '#7e22ce', '#0e7490', '#be185d', '#a16207', '#475569'],
  sequential: ['#dbeafe', '#93c5fd', '#3b82f6', '#1d4ed8', '#1e3a8a'],
  chart: {
    grid: '#e5e4e7',
    axis: '#9ca3af',
    axisLabel: '#4b5563',
    crosshair: '#6b7280',
    tooltipBg: '#111827',
    tooltipText: '#f9fafb',
  },
  surface: { bg: '#ffffff', raised: '#f4f3ec', border: '#e5e4e7' },
  text: { body: '#4b5563', heading: '#08060d' },
}
