/** Serialises an SVG with every `var(--token)` replaced by its current computed value, on the current theme's background. */
export function themedSvgMarkup(svg: SVGSVGElement): { markup: string; width: number; height: number } {
  const style = getComputedStyle(svg)
  const width = Number(svg.getAttribute('width')) || svg.clientWidth
  const height = Number(svg.getAttribute('height')) || svg.clientHeight
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const bg = style.getPropertyValue('--surface-bg').trim() || 'transparent'
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  for (const [k, v] of Object.entries({ width: '100%', height: '100%', fill: bg })) rect.setAttribute(k, v)
  clone.insertBefore(rect, clone.firstChild)
  const font = style.fontFamily
  const markup = new XMLSerializer()
    .serializeToString(clone)
    .replace(/var\((--[\w-]+)\)/g, (_, name: string) => style.getPropertyValue(name).trim() || 'currentColor')
    .replace('<svg ', `<svg font-family="${font.replace(/"/g, "'")}" `)
  return { markup, width, height }
}

/** Renders the chart's SVG to a PNG blob at 2x, in the current theme. */
export async function svgToPngBlob(svg: SVGSVGElement): Promise<Blob> {
  const { markup, width, height } = themedSvgMarkup(svg)
  const img = new Image()
  const loaded = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Could not render chart image'))
  })
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  await loaded
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.drawImage(img, 0, 0, width, height)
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
