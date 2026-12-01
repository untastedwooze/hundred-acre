import type { Theme } from '../tokens.ts'

/** Non-colour tokens, identical in the shipped light and dark themes. */
export const shared: Pick<Theme, 'space' | 'breakpoint' | 'layout' | 'radius' | 'opacity' | 'fontSize' | 'font' | 'rowDensity' | 'motionDuration'> = {
  space: { xs: '4px', sm: '8px', md: '16px', lg: '24px', xl: '32px' },
  radius: { sm: '4px', md: '8px', lg: '12px' },
  opacity: { dimmed: '0.45', area: '0.15', selection: '0.2' },
  fontSize: { xs: '11px', sm: '12px', md: '16px', lg: '20px', xl: '24px', xxl: '36px' },
  font: {
    sans: "system-ui, 'Segoe UI', Roboto, sans-serif",
    mono: "ui-monospace, Consolas, monospace",
    numeric: "ui-sans-serif, system-ui, 'Segoe UI', Roboto, sans-serif",
  },
  breakpoint: { phone: '640px' },
  layout: { pageWidth: '1126px' },
  rowDensity: '6px',
  motionDuration: '150ms',
}
