import { getActiveTheme } from '@/kit/theme'
import { chartGeometry as geo } from './geometry'

/** Serialises an SVG with every `var(--token)` replaced by its current computed value, on the current theme's background. */
export function themedSvgMarkup(svg: SVGSVGElement, background = true): { markup: string; width: number; height: number } {
  const style = getComputedStyle(svg)
  const width = Number(svg.getAttribute('width')) || svg.clientWidth
  const height = Number(svg.getAttribute('height')) || svg.clientHeight
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const bg = getActiveTheme().surface.bg
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  for (const [k, v] of Object.entries({ width: '100%', height: '100%', fill: bg })) rect.setAttribute(k, v)
  if (background) clone.insertBefore(rect, clone.firstChild)
  const font = style.fontFamily
  const markup = new XMLSerializer()
    .serializeToString(clone)
    .replace(/var\((--[\w-]+)\)/g, (_, name: string) => style.getPropertyValue(name).trim() || 'currentColor')
    .replace('<svg ', `<svg font-family="${font.replace(/"/g, "'")}" `)
  return { markup, width, height }
}

export type LegendKey = { label: string; color: string }

/** Renders the chart's SVG to a PNG blob at 2x, in the current theme, with a legend strip when `legend` is given. */
export async function svgToPngBlob(svg: SVGSVGElement, legend: LegendKey[] = []): Promise<Blob> {
  // Dense series are drawn on canvases laid under the SVG; they are composited beneath it, so the SVG goes in without its own background.
  const layers = [...(svg.parentElement?.querySelectorAll<HTMLCanvasElement>('canvas[data-canvas-marks]') ?? [])]
  const { markup, width, height: plotHeight } = themedSvgMarkup(svg, layers.length === 0)
  const style = getComputedStyle(svg)
  const theme = getActiveTheme()
  const e = geo.exportImage
  const font = `${theme.fontSize.sm} ${style.fontFamily}`
  const measure = document.createElement('canvas').getContext('2d')
  // Lay the legend out in wrapping rows beneath the plot.
  const placed: { x: number; row: number; entry: LegendKey }[] = []
  let x = e.margin
  let row = 0
  if (measure) measure.font = font
  for (const entry of legend) {
    const w = e.swatch + e.swatchGap + (measure?.measureText(entry.label).width ?? entry.label.length * geo.axis.glyphWidth) + e.margin
    if (x + w > width && x > e.margin) {
      x = e.margin
      row++
    }
    placed.push({ x, row, entry })
    x += w
  }
  const height = plotHeight + (legend.length ? (row + 1) * e.legendRow + e.legendPad : 0)
  const img = new Image()
  const loaded = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Could not render chart image'))
  })
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  await loaded
  const scale = e.scale
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.fillStyle = theme.surface.bg
  ctx.fillRect(0, 0, width, height)
  const svgBox = svg.getBoundingClientRect()
  for (const layer of layers) {
    const box = layer.getBoundingClientRect()
    if (layer.width > 0 && layer.height > 0) ctx.drawImage(layer, box.left - svgBox.left, box.top - svgBox.top, box.width, box.height)
  }
  ctx.drawImage(img, 0, 0, width, plotHeight)
  ctx.font = font
  ctx.textBaseline = 'middle'
  for (const { x, row, entry } of placed) {
    const cy = plotHeight + e.legendPad / 2 + row * e.legendRow + e.legendRow / 2
    ctx.fillStyle = style.getPropertyValue(entry.color.match(/var\((--[\w-]+)\)/)?.[1] ?? '').trim() || entry.color
    ctx.fillRect(x, cy - e.swatch / 2, e.swatch, e.swatch)
    ctx.fillStyle = theme.chart.axisLabel
    ctx.fillText(entry.label, x + e.swatch + e.swatchGap, cy)
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'))
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
