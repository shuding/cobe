[![COBE](card.png)](https://cobe.vercel.app)

<p align="center">Use any DOM element as bindable markers.<br/>CSS transitions, animations, filters, interactivity, all just work.</p>

<p align="center">High perf, zero deps, ~6KB.</p>

<p align="center">
  <video src="ideas-1_4x.mp4" poster="card.png" autoplay loop muted playsinline width="600"></video>
</p>

---

- [**Demo** and configurations](https://cobe.vercel.app)

## Quick Start

```html
<canvas
  id="cobe"
  style="width: 500px; height: 500px;"
  width="1000"
  height="1000"
></canvas>
```

```js
import createGlobe from 'cobe'

let phi = 0
let canvas = document.getElementById("cobe")

const globe = createGlobe(canvas, {
  devicePixelRatio: 2,
  width: 1000,
  height: 1000,
  phi: 0,
  theta: 0,
  dark: 0,
  diffuse: 1.2,
  scale: 1,
  mapSamples: 16000,
  mapBrightness: 6,
  baseColor: [0.3, 0.3, 0.3],
  markerColor: [1, 0.5, 1],
  glowColor: [1, 1, 1],
  offset: [0, 0],
  markers: [
    { location: [37.7595, -122.4367], size: 0.03 },
    { location: [40.7128, -74.006], size: 0.1, color: [1, 0, 0] }, // custom color
  ],
  arcs: [
    {
      from: [37.7595, -122.4367],
      to: [40.7128, -74.006],
      color: [1, 0.5, 0.5], // custom color (optional)
    },
  ],
  arcColor: [1, 0.5, 1],
  arcWidth: 0.5,
  arcHeight: 0.3,
  markerElevation: 0.02,
  markerSurface: 0, // 0 = floating disc, 1 = curved surface dot (auto from markerElevation if omitted)
  flatten: 0, // 0 = globe, 1 = flat map
  onRender: (state) => {
    // Called on every animation frame.
    // `state` will be an empty object, return updated params.
    state.phi = phi
    phi += 0.01
  },
})

// To destroy the instance and bindings:
// `globe.destroy()`
```

## Arcs

Arcs connect two locations on the globe:

```js
arcs: [
  {
    from: [37.7595, -122.4367],
    to: [35.6762, 139.6503],
    color: [1, 0.5, 0.5], // optional, uses arcColor if not set
    progress: 1, // optional, how much is drawn: 0 to 1, or a [start, end] range
  },
]
```

Animate `progress` to draw arcs in (`0` to `1`), or slide a `[start, end]` range along them for a moving pulse.

## Flat Map

`flatten` unrolls the globe into a flat map, from `0` (globe) to `1` (flat). Animate it with `globe.update({ flatten })` to transition between the two. The map scales to fit the canvas, a 2:1 canvas fits it best, and tilt (`theta`) fades out as it flattens so the flat map stays north-up. Markers, arcs and anchors follow along.

## Flat Style

`shading: 0` draws the globe unlit, in flat colors: the surface is `baseColor` and the land dots are `mapColor`, with no gradient toward the edge, no rim light and no halo. Add a fade of the land toward the edge for depth:

```js
createGlobe(canvas, {
  // ...
  shading: 0, // 1 = lit (default), 0 = flat colors
  baseColor: [0.98, 0.98, 0.98], // the surface
  mapColor: [0.56, 0.56, 0.56], // the land dots
  mapBrightness: 2, // how bold the land dots are
  mapFade: 0.3, // fades the land over the outer 30% of the radius (default 0)
})
```

`dark` and `diffuse` only apply to a lit globe. A `dark: 1` globe is lit as a tenth of `baseColor`, so give it its own `baseColor` and `mapColor` when unlit. Values of `shading` between `0` and `1` mix the two looks, and the fade is gone once the globe is half flattened.

For an outline, style the canvas. `drop-shadow()` has no spread, so a line is a few blurred shadows, each blurred by half the line's width:

```css
canvas {
  /* a 1.5px line */
  filter: drop-shadow(0 0 0.75px #ebebeb) drop-shadow(0 0 0.75px #ebebeb)
    drop-shadow(0 0 0.75px #ebebeb) drop-shadow(0 0 0.75px #ebebeb);
}
```

The shadow is cast by everything on the canvas, so it also outlines arcs and markers that rise past the globe's edge, and the flat map: remove it as the globe flattens.

## Bindable Markers & Arcs

Markers and arcs can have an `id` property for [CSS Anchor Positioning](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning):

```js
markers: [
  { location: [37.7595, -122.4367], size: 0.03, id: 'sf' },
],
arcs: [
  { from: [37.7595, -122.4367], to: [35.6762, 139.6503], id: 'sf-tokyo' },
]
```

```css
.marker-label {
  position: absolute;
  position-anchor: --cobe-sf;
  bottom: anchor(top);
  left: anchor(center);
  translate: -50% 0;
  opacity: var(--cobe-visible-sf, 0);
  filter: blur(calc((1 - var(--cobe-visible-sf, 0)) * 8px));
  transition: opacity 0.3s, filter 0.3s;
}

.arc-label {
  position: absolute;
  position-anchor: --cobe-arc-sf-tokyo;
  bottom: anchor(top);
  left: anchor(center);
  translate: -50% 0;
  opacity: var(--cobe-visible-arc-sf-tokyo, 0);
}
```

The globe exposes:
- `--cobe-{id}` / `--cobe-arc-{id}` — CSS anchor names for positioning
- `--cobe-{id}-x` / `--cobe-{id}-y` — marker screen position as a percentage, set on the canvas's parent element (also published for arcs as `--cobe-arc-{id}-x` / `--cobe-arc-{id}-y`)
- `--cobe-visible-{id}` / `--cobe-visible-arc-{id}` — visibility variable (0 when behind globe, 1 when visible)

Use the visibility variable to drive opacity, blur, scale, or any CSS property for smooth transitions.

### Browser support and fallback

CSS Anchor Positioning is supported in Chrome 125+, Edge 125+, Safari 26+, and Firefox 147+. Anywhere older, `anchor()` is silently ignored and labels collapse into a corner. That includes every browser on an older iOS — Chrome, Edge, and Firefox on iOS all use WebKit, so switching browsers is not a workaround there. The position variables above let you author a two-property fallback so labels still follow markers on those browsers. Unlike the anchor names, the position variables are set on the canvas's parent element instead of `:root`, so each globe on the page keeps its own values. The label must be a descendant of that element, both to inherit the variables and because they are percentages of its box:

```css
.marker-label {
  position: absolute;
  position-anchor: --cobe-sf;
  bottom: anchor(top);
  left: anchor(center);
  translate: -50% 0;
  margin-bottom: 8px;
  opacity: var(--cobe-visible-sf, 0);
  transition: opacity 0.3s;
}

.arc-label {
  position: absolute;
  position-anchor: --cobe-arc-sf-tokyo;
  bottom: anchor(top);
  left: anchor(center);
  translate: -50% 0;
  margin-bottom: 8px;
  opacity: var(--cobe-visible-arc-sf-tokyo, 0);
}

/* Browsers without CSS Anchor Positioning */
@supports not (anchor-name: --x) {
  .marker-label {
    left: var(--cobe-sf-x);
    bottom: calc(100% - var(--cobe-sf-y));
  }

  .arc-label {
    left: var(--cobe-arc-sf-tokyo-x);
    bottom: calc(100% - var(--cobe-arc-sf-tokyo-y));
  }
}
```

The fallback overrides `bottom` rather than setting `top`, so `translate` and `margin-bottom` keep their meaning and both code paths place the label identically — nothing above needs to change for Chromium. Keep the `@supports` block after the rules it overrides, and at the top level rather than nested: CSS Nesting is itself unsupported on some of the browsers this fallback targets.

## Acknowledgment

This project is inspired & based on the great work of:

- [Spherical Fibonacci Mapping](https://dl.acm.org/doi/10.1145/2816795.2818131), Benjamin Keinert et al.
- https://www.shadertoy.com/view/lllXz4, Inigo Quilez
- https://github.blog/2020-12-21-how-we-built-the-github-globe
- https://github.com/vaneenige/phenomenon
- https://github.com/evanw/glslx

World map asset from:

- https://de.wikipedia.org/wiki/Datei:World_map_blank_without_borders.svg

## License

The MIT License.
