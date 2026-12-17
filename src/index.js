import {
  createProgram,
  getUniformLocations,
  getAttribLocations,
} from './webgl.js'
import { createAnchorManager } from './anchor.js'

const { PI, sin, cos } = Math

// Shader sources will be injected by build
const GLOBE_VERT = __GLOBE_VERT__
const GLOBE_FRAG = __GLOBE_FRAG__
const MARKER_VERT = __MARKER_VERT__
const MARKER_FRAG = __MARKER_FRAG__
const ARC_VERT = __ARC_VERT__
const ARC_FRAG = __ARC_FRAG__

const GLOBE_R = 0.8
const UNDEFINED = undefined

/**
 * Convert lat/lon to 3D position on unit sphere
 * @param {[number, number]} location - [latitude, longitude] in degrees
 * @returns {[number, number, number]} - [x, y, z]
 */
function latLonTo3D([lat, lon]) {
  const latRad = (lat * PI) / 180
  const lonRad = (lon * PI) / 180 - PI
  const cosLat = cos(latRad)
  return [-cosLat * cos(lonRad), sin(latRad), cosLat * sin(lonRad)]
}


/**
 * Create COBE globe
 * @param {HTMLCanvasElement} canvas
 * @param {Object} opts
 * @returns {{ destroy: () => void, update: (state: Partial<COBEOptions>) => void }}
 */
export default (canvas, opts) => {
  const contextOpts = {
    alpha: true,
    stencil: false,
    antialias: true,
    depth: false,
    preserveDrawingBuffer: false,
    ...opts.context,
  }

  let gl = canvas.getContext('webgl2', contextOpts)
  const webgl2 = !!gl
  if (!gl) gl = canvas.getContext('webgl', contextOpts)

  if (!gl) return { destroy: () => {}, update: () => {} }

  let instExt

  // Device pixel ratio
  const dpr = opts.devicePixelRatio || 1
  canvas.width = opts.width * dpr
  canvas.height = opts.height * dpr

  // State
  let phi = opts.phi || 0
  let theta = opts.theta || 0
  let markers = opts.markers || []
  let arcs = opts.arcs || []

  // Options with defaults (mutable for dynamic updates)
  let mapSamples = opts.mapSamples || 10000
  let mapBrightness = opts.mapBrightness ?? 1
  let mapBaseBrightness = opts.mapBaseBrightness || 0
  let baseColor = opts.baseColor || [1, 1, 1]
  let markerColor = opts.markerColor || [1, 0.5, 0]
  let glowColor = opts.glowColor || [1, 1, 1]
  let arcColor = opts.arcColor || [0.3, 0.6, 1]
  let arcWidth = opts.arcWidth ?? 1
  let arcHeight = opts.arcHeight ?? 0.2
  let diffuse = opts.diffuse ?? 1
  let dark = opts.dark || 0
  let opacity = opts.opacity ?? 1
  let offsetOpt = opts.offset || [0, 0]
  let scaleOpt = opts.scale || 1
  let markerElevation = opts.markerElevation ?? 0.05
  let markerSurface = opts.markerSurface
  let flatten = opts.flatten || 0
  let shading = opts.shading ?? 1
  let mapColor = opts.mapColor
  let mapFade = opts.mapFade || 0

  // WebGL objects, created by initGL() and again after a lost context is restored
  let globeProgram, markerProgram, arcProgram
  let quadBuffer, arcSegmentBuffer, markerInstanceBuffer, arcInstanceBuffer
  let globeUniforms, markerUniforms, markerAttribs, arcUniforms, arcAttribs
  let globePositionAttrib, texture
  const arcSegmentCount = 66 // (32 + 1) * 2

  const image = new Image()

  function initGL() {
    instExt = webgl2 ? null : gl.getExtension('ANGLE_instanced_arrays')

    // Create shader programs
    globeProgram = createProgram(gl, GLOBE_VERT, GLOBE_FRAG)
    markerProgram = createProgram(gl, MARKER_VERT, MARKER_FRAG)
    arcProgram = createProgram(gl, ARC_VERT, ARC_FRAG)


    // Buffers
    quadBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    )

    arcSegmentBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, arcSegmentBuffer)
    const vertices = []
    for (let i = 0; i <= 32; i++) {
      const t = i / 32
      vertices.push(t, -1, t, 1)
    }
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW)

    // Instance buffers
    markerInstanceBuffer = gl.createBuffer()
    arcInstanceBuffer = gl.createBuffer()

    // Globe uniforms
    globeUniforms = getUniformLocations(gl, globeProgram, [
      GLOBE_F_uResolution,
      GLOBE_F_rotation,
      GLOBE_F_dots,
      GLOBE_F_scale,
      GLOBE_F_offset,
      GLOBE_F_baseColor,
      GLOBE_F_glowColor,
      GLOBE_F_renderParams,
      GLOBE_F_mapBaseBrightness,
      GLOBE_F_uTexture,
      GLOBE_F_flatten,
      GLOBE_F_shading,
      GLOBE_F_landColor,
    ])

    // Marker uniforms
    markerUniforms = getUniformLocations(gl, markerProgram, [
      MARKER_phi,
      MARKER_theta,
      MARKER_uResolution,
      MARKER_scale,
      MARKER_offset,
      MARKER_markerColor,
      MARKER_glowColor,
      MARKER_lightingParams,
      MARKER_markerElevation,
      MARKER_markerSurface,
      MARKER_flatten,
    ])

    // Marker attributes
    markerAttribs = getAttribLocations(gl, markerProgram, [
      MARKER_aPosition,
      MARKER_aMarkerPos,
      MARKER_aMarkerSize,
      MARKER_aMarkerColor,
      MARKER_aHasColor,
    ])

    // Arc uniforms
    arcUniforms = getUniformLocations(gl, arcProgram, [
      ARC_phi,
      ARC_theta,
      ARC_uResolution,
      ARC_scale,
      ARC_offset,
      ARC_arcColor,
      ARC_markerElevation,
      ARC_flatten,
    ])

    // Arc attributes
    arcAttribs = getAttribLocations(gl, arcProgram, [
      ARC_aPosition,
      ARC_aArcFrom,
      ARC_aArcTo,
      ARC_aArcHeight,
      ARC_aArcWidth,
      ARC_aArcColor,
      ARC_aHasColor,
      ARC_aArcProgress,
    ])

    // Globe attribute
    globePositionAttrib = gl.getAttribLocation(
      globeProgram,
      GLOBE_V_aPosition,
    )

    // Load texture
    texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGB,
      1,
      1,
      0,
      gl.RGB,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0]),
    )
    // Set filtering for placeholder (no mipmaps)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    // After a restore, the land texture is already loaded
    if (image.complete && image.naturalWidth) uploadImage()
  }

  function uploadImage() {
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
  }

  initGL()
  if (!globeProgram) return { destroy: () => {}, update: () => {} }

  // A lost context drops every WebGL object: let the browser restore it, then
  // build them again and redraw with the current state
  const onContextLost = (e) => e.preventDefault()
  const onContextRestored = () => {
    initGL()
    update({ markers, arcs })
  }
  canvas.addEventListener('webglcontextlost', onContextLost)
  canvas.addEventListener('webglcontextrestored', onContextRestored)

  image.onload = () => {
    uploadImage()
    // Re-render so the land texture is visible immediately
    update({})
  }
  image.src = __TEXTURE__

  /**
   * Update marker instance data
   */
  function updateMarkers(newMarkers) {
    markers = newMarkers

    // 8 floats per marker: x, y, z, size, r, g, b, hasColor
    const markerData = new Float32Array(markers.length * 8)

    markers.forEach((m, i) => {
      markerData.set(
        [
          ...latLonTo3D(m.location),
          m.size,
          ...(m.color || [0, 0, 0]),
          m.color ? 1 : 0,
        ],
        i * 8,
      )
    })

    gl.bindBuffer(gl.ARRAY_BUFFER, markerInstanceBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, markerData, gl.DYNAMIC_DRAW)
  }

  /**
   * Drawn range of an arc: `progress` is an end point (drawn from the start)
   * or a [start, end] range, from 0 at `from` to 1 at `to`
   * @returns {[number, number]}
   */
  function progressRange({ progress }) {
    return progress?.length ? progress : [0, progress ?? 1]
  }

  /**
   * Update arc instance data
   */
  // Track valid arc count (arcs with resolved endpoints)
  let validArcCount = 0

  function updateArcs(newArcs) {
    arcs = newArcs
    validArcCount = arcs.length

    // 14 floats per arc: from(3), to(3), height, width, color(3), hasColor, progress(2)
    const arcData = new Float32Array(arcs.length * 14)

    arcs.forEach((arc, i) => {
      arcData.set(
        [
          ...latLonTo3D(arc.from),
          ...latLonTo3D(arc.to),
          arcHeight + markerElevation,
          arcWidth * 0.005,
          ...(arc.color || [0, 0, 0]),
          arc.color ? 1 : 0,
          ...progressRange(arc),
        ],
        i * 14,
      )
    })

    gl.bindBuffer(gl.ARRAY_BUFFER, arcInstanceBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, arcData, gl.DYNAMIC_DRAW)
  }

  /**
   * Rotate a world-space point by yaw only (same as rotate(0, phi) * p in
   * shaders); tilt is applied after flattening
   * @param {[number, number, number]} p
   * @returns {[number, number, number]}
   */
  function rotate(p) {
    const c = cos(phi)
    const s = sin(phi)
    return [c * p[0] + s * p[2], p[1], c * p[2] - s * p[0]]
  }

  /**
   * Project a yawed point onto the flattened surface, tilt it, and map it to
   * normalized canvas coordinates (mirrors project() in arc.glslx)
   * @param {[number, number, number]} v - yawed point
   * @param {number} [lonRef] - unwrap longitude around this value
   */
  function toScreen(v, lonRef = Math.atan2(v[0], v[2])) {
    const f = Math.max(1 - flatten, 0.01)
    const R = GLOBE_R / f
    const tilt = theta * f
    const cT = cos(tilt)
    const sT = sin(tilt)
    const h = Math.hypot(...v)
    const lon = lonRef + ((Math.atan2(v[0], v[2]) - lonRef + 3 * PI) % (2 * PI)) - PI
    const a = f * Math.asin(v[1] / h)
    const b = f * lon
    const k = R + h - GLOBE_R
    const nx = cos(a) * sin(b) * k
    const ny = sin(a) * k
    const nz = cos(a) * cos(b) * k
    const y = cT * ny - sT * (nz + GLOBE_R - R)
    const scale = getScale()

    return {
      x: ((nx / (canvas.width / canvas.height)) * scale + (offsetOpt[0] * scale * dpr) / canvas.width + 1) / 2,
      y: (-y * scale + (offsetOpt[1] * scale * dpr) / canvas.height + 1) / 2,
      // Facing the viewer or outside the silhouette, and not past the map edge
      visible:
        (sT * ny + cT * nz >= 0 || Math.hypot(nx, y - sT * (R - GLOBE_R)) >= R) &&
        (f >= 0.5 || Math.abs(lon) <= PI),
    }
  }

  /**
   * Scale with the flattening shape fit into the canvas like
   * `object-fit: contain`, relative to how the globe fits (so flatten 0 is
   * unchanged)
   */
  function getScale() {
    const s = Math.max(1 - flatten, 0.01)
    const aspect = canvas.width / canvas.height
    // Half width and half height of the shape, in globe radii
    const w = sin(Math.min(s * PI, PI / 2)) / s
    const h = sin((s * PI) / 2) / s
    return (scaleOpt * Math.min(aspect / w, 1 / h)) / Math.min(aspect, 1)
  }

  /**
   * Project a location to screen coordinates
   */
  function project(location) {
    const pos3D = latLonTo3D(location)
    const r = GLOBE_R + markerElevation
    return toScreen(rotate([pos3D[0] * r, pos3D[1] * r, pos3D[2] * r]))
  }

  /**
   * Project arc midpoint to screen coordinates
   */
  function projectArcMidpoint(arc) {
    const fromDir = latLonTo3D(arc.from)
    const toDir = latLonTo3D(arc.to)

    const midSum = [
      fromDir[0] + toDir[0],
      fromDir[1] + toDir[1],
      fromDir[2] + toDir[2],
    ]
    const len = (midSum[0] ** 2 + midSum[1] ** 2 + midSum[2] ** 2) ** 0.5
    if (len < 0.001) return null

    // Bezier at t=0.5: 0.25*(from+to) + 0.5*mid, simplified
    const s =
      0.25 * (GLOBE_R + markerElevation) +
      (0.5 * (GLOBE_R + arcHeight + markerElevation)) / len
    const fromV = rotate(fromDir)
    const pos = toScreen(
      rotate([midSum[0] * s, midSum[1] * s, midSum[2] * s]),
      Math.atan2(fromV[0], fromV[2]),
    )
    // Hidden until the drawn part of the arc reaches its midpoint
    const [start, end] = progressRange(arc)
    pos.visible &&= start <= 0.5 && end >= 0.5
    return pos
  }

  /**
   * Set up instanced attribute
   */
  function setupInstancedAttribute(attrib, size, stride, offset, divisor) {
    if (attrib < 0) return
    gl.enableVertexAttribArray(attrib)
    gl.vertexAttribPointer(attrib, size, gl.FLOAT, false, stride, offset)

    if (webgl2) {
      gl.vertexAttribDivisor(attrib, divisor)
    } else if (instExt) {
      instExt.vertexAttribDivisorANGLE(attrib, divisor)
    }
  }

  /**
   * Draw instanced
   */
  function drawInstanced(count) {
    if (webgl2) {
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count)
    } else if (instExt) {
      instExt.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 6, count)
    } else {
      // Fallback: draw one at a time (slow)
      for (let i = 0; i < count; i++) {
        gl.drawArrays(gl.TRIANGLES, 0, 6)
      }
    }
  }


  // Anchor elements
  const wrapper = document.createElement('div')
  wrapper.style.cssText = 'position:relative;width:100%;height:100%'
  canvas.parentElement?.insertBefore(wrapper, canvas)
  wrapper.append(canvas)
  const anchorManager = createAnchorManager(wrapper)

  /**
   * Update state and trigger a re-render
   * @param {Object} state - State updates to apply
   */
  function update(state) {
    // Update state from provided values
    if (state.phi != UNDEFINED) phi = state.phi
    if (state.theta != UNDEFINED) theta = state.theta
    if (state.markers) updateMarkers(state.markers)
    if (state.arcs) updateArcs(state.arcs)

    if (state.width && state.height) {
      canvas.width = state.width * dpr
      canvas.height = state.height * dpr
    }

    // Update appearance options
    if (state.mapSamples != UNDEFINED) mapSamples = state.mapSamples
    if (state.mapBrightness != UNDEFINED) mapBrightness = state.mapBrightness
    if (state.mapBaseBrightness != UNDEFINED)
      mapBaseBrightness = state.mapBaseBrightness
    if (state.baseColor != UNDEFINED) baseColor = state.baseColor
    if (state.markerColor != UNDEFINED) markerColor = state.markerColor
    if (state.glowColor != UNDEFINED) glowColor = state.glowColor
    if (state.arcColor != UNDEFINED) arcColor = state.arcColor
    if (state.arcWidth != UNDEFINED) arcWidth = state.arcWidth
    if (state.arcHeight != UNDEFINED) arcHeight = state.arcHeight
    if (state.diffuse != UNDEFINED) diffuse = state.diffuse
    if (state.dark != UNDEFINED) dark = state.dark
    if (state.opacity != UNDEFINED) opacity = state.opacity
    if (state.offset != UNDEFINED) offsetOpt = state.offset
    if (state.scale != UNDEFINED) scaleOpt = state.scale
    if (state.markerElevation != UNDEFINED)
      markerElevation = state.markerElevation
    if ('markerSurface' in state) markerSurface = state.markerSurface
    if (state.flatten != UNDEFINED) flatten = state.flatten
    if (state.shading != UNDEFINED) shading = state.shading
    if ('mapColor' in state) mapColor = state.mapColor
    if (state.mapFade != UNDEFINED) mapFade = state.mapFade

    const scale = getScale()

    // Update anchor positions
    anchorManager.m(markers, project)
    anchorManager.a(arcs, projectArcMidpoint)
    anchorManager.s()

    // Set viewport
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)

    // Enable blending for transparency
    gl.enable(gl.BLEND)
    // A styled globe is premultiplied, so that its antialiased edge keeps its
    // alpha. This is `styled` in globe.frag.glslx, which gets shading as a
    // 32-bit float. Arcs output alpha 1, which blends the same either way.
    const lit = Math.min(Math.max(shading, 0), 1)
    gl.blendFunc(
      Math.fround(lit) < 1 ? gl.ONE : gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
    )

    // === Pass 1: Globe ===
    gl.useProgram(globeProgram)

    // Bind quad buffer
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
    gl.enableVertexAttribArray(globePositionAttrib)
    gl.vertexAttribPointer(globePositionAttrib, 2, gl.FLOAT, false, 0, 0)
    // Reset divisor to 0 for non-instanced draw (may have been set by previous frame's instanced draws)
    if (webgl2) {
      gl.vertexAttribDivisor(globePositionAttrib, 0)
    } else if (instExt) {
      instExt.vertexAttribDivisorANGLE(globePositionAttrib, 0)
    }

    // Set uniforms
    gl.uniform2f(
      globeUniforms[GLOBE_F_uResolution],
      canvas.width,
      canvas.height,
    )
    gl.uniform2f(globeUniforms[GLOBE_F_rotation], phi, theta)
    gl.uniform1f(globeUniforms[GLOBE_F_dots], mapSamples)
    gl.uniform1f(globeUniforms[GLOBE_F_scale], scale)
    gl.uniform2f(
      globeUniforms[GLOBE_F_offset],
      offsetOpt[0] * dpr,
      offsetOpt[1] * dpr,
    )
    gl.uniform3fv(globeUniforms[GLOBE_F_baseColor], baseColor)
    gl.uniform3fv(globeUniforms[GLOBE_F_glowColor], glowColor)
    gl.uniform4f(
      globeUniforms[GLOBE_F_renderParams],
      mapBrightness,
      diffuse,
      dark,
      opacity,
    )
    gl.uniform1f(globeUniforms[GLOBE_F_mapBaseBrightness], mapBaseBrightness)
    gl.uniform1i(globeUniforms[GLOBE_F_uTexture], 0)
    gl.uniform1f(globeUniforms[GLOBE_F_flatten], flatten)
    gl.uniform1f(globeUniforms[GLOBE_F_shading], lit)
    // Unlit land defaults to the color of lit land at mapBrightness 1
    const land = mapColor || baseColor
    const landScale = mapColor ? 1 : 0.1 + dark
    gl.uniform4f(
      globeUniforms[GLOBE_F_landColor],
      land[0] * landScale,
      land[1] * landScale,
      land[2] * landScale,
      mapFade,
    )

    // Bind texture to unit 0
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)

    gl.drawArrays(gl.TRIANGLES, 0, 6)

    // === Pass 2: Arcs ===
    if (arcProgram && validArcCount > 0) {
      gl.useProgram(arcProgram)

      // Bind arc segment buffer for position (t, offset pairs along curve)
      gl.bindBuffer(gl.ARRAY_BUFFER, arcSegmentBuffer)
      if (arcAttribs[ARC_aPosition] >= 0) {
        gl.enableVertexAttribArray(arcAttribs[ARC_aPosition])
        gl.vertexAttribPointer(
          arcAttribs[ARC_aPosition],
          2,
          gl.FLOAT,
          false,
          0,
          0,
        )
        if (webgl2) gl.vertexAttribDivisor(arcAttribs[ARC_aPosition], 0)
        else if (instExt)
          instExt.vertexAttribDivisorANGLE(arcAttribs[ARC_aPosition], 0)
      }

      // Bind instance buffer
      gl.bindBuffer(gl.ARRAY_BUFFER, arcInstanceBuffer)
      const arcStride = 14 * 4 // 14 floats * 4 bytes

      setupInstancedAttribute(arcAttribs[ARC_aArcFrom], 3, arcStride, 0, 1)
      setupInstancedAttribute(arcAttribs[ARC_aArcTo], 3, arcStride, 12, 1)
      setupInstancedAttribute(arcAttribs[ARC_aArcHeight], 1, arcStride, 24, 1)
      setupInstancedAttribute(arcAttribs[ARC_aArcWidth], 1, arcStride, 28, 1)
      setupInstancedAttribute(arcAttribs[ARC_aArcColor], 3, arcStride, 32, 1)
      setupInstancedAttribute(arcAttribs[ARC_aHasColor], 1, arcStride, 44, 1)
      setupInstancedAttribute(arcAttribs[ARC_aArcProgress], 2, arcStride, 48, 1)

      // Set uniforms
      gl.uniform1f(arcUniforms[ARC_phi], phi)
      gl.uniform1f(arcUniforms[ARC_theta], theta)
      gl.uniform2f(arcUniforms[ARC_uResolution], canvas.width, canvas.height)
      gl.uniform1f(arcUniforms[ARC_scale], scale)
      gl.uniform2f(
        arcUniforms[ARC_offset],
        offsetOpt[0] * dpr,
        offsetOpt[1] * dpr,
      )
      gl.uniform3fv(arcUniforms[ARC_arcColor], arcColor)
      gl.uniform1f(arcUniforms[ARC_markerElevation], markerElevation)
      gl.uniform1f(arcUniforms[ARC_flatten], flatten)

      // Draw arcs using TRIANGLE_STRIP
      if (webgl2) {
        gl.drawArraysInstanced(
          gl.TRIANGLE_STRIP,
          0,
          arcSegmentCount,
          validArcCount,
        )
      } else if (instExt) {
        instExt.drawArraysInstancedANGLE(
          gl.TRIANGLE_STRIP,
          0,
          arcSegmentCount,
          validArcCount,
        )
      } else {
        // Fallback: draw one arc at a time
        for (let i = 0; i < validArcCount; i++) {
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, arcSegmentCount)
        }
      }
    }

    // === Pass 3: Markers ===
    if (markerProgram && markers.length > 0) {
      gl.blendFuncSeparate(
        gl.SRC_ALPHA,
        gl.ONE_MINUS_SRC_ALPHA,
        gl.ONE,
        gl.ONE_MINUS_SRC_ALPHA,
      )
      gl.useProgram(markerProgram)

      // Bind quad buffer for position
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
      if (markerAttribs[MARKER_aPosition] >= 0) {
        gl.enableVertexAttribArray(markerAttribs[MARKER_aPosition])
        gl.vertexAttribPointer(
          markerAttribs[MARKER_aPosition],
          2,
          gl.FLOAT,
          false,
          0,
          0,
        )
        if (webgl2) gl.vertexAttribDivisor(markerAttribs[MARKER_aPosition], 0)
        else if (instExt)
          instExt.vertexAttribDivisorANGLE(markerAttribs[MARKER_aPosition], 0)
      }

      // Bind instance buffer
      gl.bindBuffer(gl.ARRAY_BUFFER, markerInstanceBuffer)
      const markerStride = 8 * 4 // 8 floats * 4 bytes

      setupInstancedAttribute(
        markerAttribs[MARKER_aMarkerPos],
        3,
        markerStride,
        0,
        1,
      )
      setupInstancedAttribute(
        markerAttribs[MARKER_aMarkerSize],
        1,
        markerStride,
        12,
        1,
      )
      setupInstancedAttribute(
        markerAttribs[MARKER_aMarkerColor],
        3,
        markerStride,
        16,
        1,
      )
      setupInstancedAttribute(
        markerAttribs[MARKER_aHasColor],
        1,
        markerStride,
        28,
        1,
      )

      // Set uniforms
      gl.uniform1f(markerUniforms[MARKER_phi], phi)
      gl.uniform1f(markerUniforms[MARKER_theta], theta)
      gl.uniform2f(
        markerUniforms[MARKER_uResolution],
        canvas.width,
        canvas.height,
      )
      gl.uniform1f(markerUniforms[MARKER_scale], scale)
      gl.uniform2f(
        markerUniforms[MARKER_offset],
        offsetOpt[0] * dpr,
        offsetOpt[1] * dpr,
      )
      gl.uniform3fv(markerUniforms[MARKER_markerColor], markerColor)
      // Unlit surface markers keep their color and opacity up to the limb: no
      // rim light, and no lighting from mapBrightness and diffuse. At shading
      // 1 these are exactly glowColor, mapBrightness and diffuse.
      gl.uniform3f(
        markerUniforms[MARKER_glowColor],
        glowColor[0] * lit,
        glowColor[1] * lit,
        glowColor[2] * lit,
      )
      gl.uniform2f(
        markerUniforms[MARKER_lightingParams],
        mapBrightness * lit + (1 - lit),
        diffuse * lit,
      )
      gl.uniform1f(markerUniforms[MARKER_markerElevation], markerElevation)
      const t = Math.min(Math.max(markerElevation / 0.03, 0), 1)
      gl.uniform1f(
        markerUniforms[MARKER_markerSurface],
        markerSurface != UNDEFINED
          ? Math.min(Math.max(markerSurface, 0), 1)
          : 1 - t * t * (3 - 2 * t),
      )
      gl.uniform1f(markerUniforms[MARKER_flatten], flatten)

      drawInstanced(markers.length)
    }
  }

  // Initialize
  update({ markers, arcs })

  // Return public API
  return {
    update,
    destroy: () => {
      image.onload = null
      canvas.removeEventListener('webglcontextlost', onContextLost)
      canvas.removeEventListener('webglcontextrestored', onContextRestored)
      gl.deleteTexture(texture)
      // Clean up WebGL resources
      gl.deleteBuffer(quadBuffer)
      gl.deleteBuffer(arcSegmentBuffer)
      gl.deleteBuffer(markerInstanceBuffer)
      gl.deleteBuffer(arcInstanceBuffer)
      gl.deleteProgram(globeProgram)
      if (markerProgram) gl.deleteProgram(markerProgram)
      if (arcProgram) gl.deleteProgram(arcProgram)

      // Clean up anchor elements
      anchorManager.r()
    },
  }
}
