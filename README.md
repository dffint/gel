# GEL - Glyph Extruder Lab / svg2glb

## Glyph Extruder Lab

- Launch Studio Lab to create sidecar/ and glb/ files and modify level configs
- Edit levels/*.json to add characters to levels
- Edit levels/manifest.json to configure worlds

```bash
bun install
bun server.ts
```

## svg2glb

```bash
🎨 GEL svg2glb: Standalone Headless SVG/Emoji to 3D Toy GLB Generator

Usage:
  bun svg2glb <input> [sidecar] [options]
  bun run svg2glb <input> [sidecar] [options]

Inputs:
  <input>               SVG file ('inky.svg'), Unicode emoji ('🐙'), Twemoji hex ('1f419'),
                        web URL ('https://...'), or Sidecar file ('inky.sidecar.json')
  [sidecar]             Optional path to character sidecar JSON ('inky.sidecar.json')

Options:
  -o, --output <file>    Output GLB file path (default: <name>.glb)
  -s, --sidecar <file>   Path to sidecar JSON configuration
  -t, --technique <tech> Extrusion technique:
                         smooth-vinyl    (default: contour-relaxed organic toy)
                         seamless-welded (closed seam, no rim wall)
                         molded-band     (crisp molded edge band with rim colors)
                         uv-inset        (clamped perimeter UVs)
                         original        (planar grid extrusion)
  -d, --depth <scale>    Extrusion depth scale (e.g. 0.28, or 'auto' for autoscale)
  -r, --res <n>          Grid sampling resolution (default: 120)
  -m, --style <name>     Material style ('classic', 'sofubi', 'molded-band')
      --wireframe        Generate wireframe geometry
      --no-dilate        Disable boundary color dilation
  -h, --help             Show this help guide

Examples:
  # Using local SVG and sidecar
  bun svg2glb inky.svg inky.sidecar.json -o inky-new.glb

  # Using a Unicode emoji
  bun svg2glb 🐙 -o octopus.glb

  # Using a Twemoji hex code with auto-detected sidecar
  bun svg2glb 1f408 mrmeow.sidecar.json -o cat.glb

  # Custom technique and depth
  bun svg2glb inky.svg -t molded-band -d 0.35 -o inky-band.glb
```
