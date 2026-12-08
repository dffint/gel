#!/usr/bin/env bun
import { writeFileSync, existsSync, readFileSync } from 'fs';
import { resolve, basename, dirname } from 'path';
import { generateToyGLB } from './js/toy-builder.js';
import { loadSidecar } from './js/emoji-extractor.js';

function printHelp() {
  console.log(`
🎨 Mojinator svg2glb: Standalone Headless SVG/Emoji to 3D Toy GLB Generator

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
`);
}

function parseArgs() {
  const rawArgs = process.argv.slice(2);
  if (rawArgs.length === 0 || rawArgs.includes('-h') || rawArgs.includes('--help')) {
    printHelp();
    process.exit(0);
  }

  const options = {
    input: null,
    sidecar: null,
    output: null,
    technique: null,
    depth: null,
    resolution: null,
    style: null,
    wireframe: false,
    dilate: true
  };

  const positional = [];

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];

    if (arg === '-o' || arg === '--output') {
      options.output = rawArgs[++i];
    } else if (arg === '-s' || arg === '--sidecar') {
      options.sidecar = rawArgs[++i];
    } else if (arg === '-t' || arg === '--technique') {
      options.technique = rawArgs[++i];
    } else if (arg === '-d' || arg === '--depth') {
      options.depth = rawArgs[++i];
    } else if (arg === '-r' || arg === '--res' || arg === '--resolution') {
      options.resolution = parseInt(rawArgs[++i], 10);
    } else if (arg === '-m' || arg === '--style') {
      options.style = rawArgs[++i];
    } else if (arg === '--wireframe') {
      options.wireframe = true;
    } else if (arg === '--no-dilate') {
      options.dilate = false;
    } else if (arg.startsWith('-')) {
      console.error(`⚠️  Unknown option: ${arg}`);
      printHelp();
      process.exit(1);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length > 0) {
    options.input = positional[0];
  }

  if (positional.length > 1 && !options.sidecar) {
    options.sidecar = positional[1];
  }

  return options;
}

async function main() {
  const startTime = Date.now();
  const args = parseArgs();

  if (!args.input) {
    console.error('❌ Error: No input provided.');
    printHelp();
    process.exit(1);
  }

  let inputSource = args.input;
  let sidecarPath = args.sidecar;

  // If input is a sidecar JSON file itself, extract its emoji/svg target
  let candidateSidecar = inputSource;
  if (!existsSync(candidateSidecar) && existsSync(resolve('sidecar', candidateSidecar))) {
    candidateSidecar = resolve('sidecar', candidateSidecar);
  } else if (!existsSync(candidateSidecar) && existsSync(resolve('sidecar', `${candidateSidecar}.sidecar.json`))) {
    candidateSidecar = resolve('sidecar', `${candidateSidecar}.sidecar.json`);
  }

  if (candidateSidecar.endsWith('.sidecar.json') || (candidateSidecar.endsWith('.json') && existsSync(candidateSidecar))) {
    try {
      const parsed = JSON.parse(readFileSync(candidateSidecar, 'utf-8'));
      if (!sidecarPath) sidecarPath = candidateSidecar;
      if (parsed.svg && existsSync(parsed.svg)) {
        inputSource = parsed.svg;
      } else if (parsed.emoji) {
        inputSource = parsed.emoji;
      }
    } catch (_) {}
  }

  console.log('🎨 Mojinator svg2glb');
  console.log('────────────────────────────────────────────────────────────');
  console.log(`📥 Input:       ${inputSource}`);
  if (sidecarPath) {
    console.log(`📋 Sidecar:     ${sidecarPath}`);
  }

  const buildOptions = {
    sidecar: sidecarPath,
    technique: args.technique,
    depthScale: args.depth,
    resolution: args.resolution,
    style: args.style,
    wireframe: args.wireframe,
    dilate: args.dilate
  };

  try {
    const result = await generateToyGLB(inputSource, buildOptions);

    console.log(`⚙️  Technique:   ${result.options.technique}`);
    console.log(`📐 Depth Scale: ${result.options.depthScale}`);
    console.log(`🔲 Resolution:  ${result.data.res} x ${result.data.res}`);
    console.log(`✨ Style:       ${result.options.style}`);
    console.log('────────────────────────────────────────────────────────────');
    console.log(`🔨 Mesh:        ${result.geometry.attributes.position.count.toLocaleString()} vertices, ${(result.geometry.index.count / 3).toLocaleString()} triangles`);

    // Determine output file path
    let outputPath = args.output;
    if (!outputPath) {
      if (result.data.sidecar?.glb) {
        outputPath = result.data.sidecar.glb;
      } else {
        const base = result.data.source?.name || 'toy';
        outputPath = `${base}.glb`;
      }
    }

    const resolvedOutput = resolve(process.cwd(), outputPath);
    writeFileSync(resolvedOutput, result.buffer);

    const sizeKb = (result.buffer.byteLength / 1024).toFixed(1);
    const elapsed = Date.now() - startTime;

    console.log(`💾 Saved:       ${outputPath} (${sizeKb} KB)`);
    console.log(`✨ Completed in ${elapsed}ms!`);
  } catch (err) {
    console.error(`\n❌ Failed to generate GLB: ${err.message}`);
    if (process.env.DEBUG) {
      console.error(err.stack);
    }
    process.exit(1);
  }
}

main();
