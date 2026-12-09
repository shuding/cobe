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

export type AnchorUpdateEvent = CustomEventInit<{
  key?: string;
  anchorName?: string;
  position?: { x: number; y: number; visible: number };
}>;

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
  /** Unrolls the globe into a flat map: 0 is a globe, 1 is a flat map. */
  flatten?: number
}

export interface Globe {
  update: (state: Partial<COBEOptions>) => void
  destroy: () => void
}

export default function createGlobe(
  canvas: HTMLCanvasElement,
  opts: COBEOptions,
): Globe
