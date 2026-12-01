/** The one token schema. A theme supplies a value for every token; a missing token is a type error. */

export type Color = string // '#rgb' or '#rrggbb'

export type Tuple<T, N extends number, R extends T[] = []> = R['length'] extends N ? R : Tuple<T, N, [...R, T]>

export type Theme = {
  id: string
  label: string
  /** Which OS colour scheme this theme answers to in System mode. */
  scheme: 'light' | 'dark'
  tone: {
    gain: Color
    loss: Color
    neutral: Color
    accent: Color
    warning: Color
    muted: Color
  }
  /** Categorical series 1-8. */
  series: Tuple<Color, 8>
  /** Sequential ramp, low to high. */
  sequential: Tuple<Color, 5>
  chart: {
    grid: Color
    axis: Color
    axisLabel: Color
    crosshair: Color
    tooltipBg: Color
    tooltipText: Color
  }
  surface: { bg: Color; raised: Color; border: Color }
  text: { body: Color; heading: Color }
  space: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', string>
  radius: Record<'sm' | 'md' | 'lg', string>
  fontSize: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl', string>
  font: { sans: string; mono: string; numeric: string }
  /** Opacities, as unitless numbers 0-1: a dimmed (toggled-off) control, an area-fill under a line, a drag selection. */
  opacity: Record<'dimmed' | 'area' | 'selection', string>
  /** Container width below which multi-column layouts collapse to one column. */
  breakpoint: { phone: string }
  layout: { pageWidth: string }
  /** Vertical padding of a table row. */
  rowDensity: string
  /** Duration of animations, e.g. '150ms'. Forced to zero under reduced motion. */
  motionDuration: string
}
