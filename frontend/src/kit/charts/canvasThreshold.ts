/** Total visible points (across visible series) above which a chart draws its series on canvas instead of SVG. */
export const CANVAS_THRESHOLD = 2000

let override: number | null = null

/** The threshold in force: the kit constant, or a test's override. Not part of the public chart props. */
export const canvasThreshold = () => override ?? CANVAS_THRESHOLD

/** Test-only: lower (or restore, with null) the threshold so canvas paths need not build thousands of points. */
export function setCanvasThresholdForTests(n: number | null): void {
  override = n
}
