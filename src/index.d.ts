export interface Marker {
  location: [number, number]
  size: number
  color?: [number, number, number]
  id?: string
}

export interface Arc {
  from: [number, number]
  to: [number, number]
  color?: [number, number, number]
  id?: string
  /**
   * How much of the arc is drawn, from 0 at `from` to 1 at `to` (default 1).
   * A number draws from the start; a [start, end] range draws a segment.
   */
  progress?: number | [number, number]
}

export interface COBEOptions {
  width: number
  height: number
  phi: number
  theta: number
  mapSamples: number
  mapBrightness: number
  mapBaseBrightness?: number
  baseColor: [number, number, number]
  markerColor: [number, number, number]
  glowColor: [number, number, number]
  markers?: Marker[]
  diffuse: number
  devicePixelRatio: number
  dark: number
  opacity?: number
  offset?: [number, number]
  scale?: number
  context?: WebGLContextAttributes

  // New in v2
  arcs?: Arc[]
  arcColor?: [number, number, number]
  arcWidth?: number
  arcHeight?: number
  markerElevation?: number
  /**
   * Morphs markers between floating discs (0) and curved, shaded surface dots (1).
   * When omitted (or reset to `undefined` in `update()`), automatically transitions
   * from 1 at `markerElevation` 0 to 0 by 0.03.
   */
  markerSurface?: number | undefined
  /** Unrolls the globe into a flat map: 0 is a globe, 1 is a flat map. */
  flatten?: number
  /**
   * How much the globe is lit, from 0 to 1: 1 (default) shades it as before,
   * 0 draws it in flat colors. Unlit, the surface is `baseColor`, the land
   * dots are `mapColor`, surface markers keep their color and opacity up to
   * the edge, the edge is antialiased, and there is no rim light and no halo.
   * Values in between mix the two looks. `dark` and `diffuse` only apply to
   * the lit look.
   */
  shading?: number
  /**
   * Color of the land dots when the globe is unlit (`shading` below 1), where
   * `mapBrightness` is how bold the dots are. When omitted (or reset to
   * `undefined` in `update()`), it is `baseColor × (0.1 + dark)`, the color of
   * lit land at `mapBrightness` 1. With `dark: 1` that is close to
   * `baseColor`, which is the unlit surface: give an unlit globe both colors.
   */
  mapColor?: [number, number, number] | undefined
  /**
   * Fades unlit land dots into the surface toward the globe's edge: the share
   * of the radius, from 0 to 1 and from the edge in, that the fade covers. 0
   * (default) is no fade. The fade is gone once the globe is half flattened.
   */
  mapFade?: number
  /**
   * Width of an outline just inside the globe's edge, in pixels (scaled by
   * `devicePixelRatio`). 0 (default) draws none. While the globe flattens, the
   * outline follows the sphere's edge only, not the cut edges of the map, and
   * it is gone once the globe is half flattened.
   */
  outlineWidth?: number
  /**
   * Color of the outline. When omitted (or reset to `undefined` in
   * `update()`), it is `glowColor`.
   */
  outlineColor?: [number, number, number] | undefined
}

export interface Globe {
  update: (state: Partial<COBEOptions>) => void
  destroy: () => void
}

export default function createGlobe(
  canvas: HTMLCanvasElement,
  opts: COBEOptions,
): Globe
