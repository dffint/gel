import { readdir, stat, readFile, writeFile, copyFile } from "node:fs/promises";
import { join, basename } from "node:path";
import { generateToyGLB } from "./js/toy-builder.js";

const PORT = Number(process.env.PORT) || 3001;
const GLB_DIR = join(import.meta.dir, "glb");
const SIDECAR_DIR = join(import.meta.dir, "sidecar");
const LEVELS_DIR = join(import.meta.dir, "levels");
const PUBLIC_DIR = import.meta.dir;

interface ModelItem {
  id: string;
  filename: string;
  displayName: string;
  sizeBytes: number;
  sizeFormatted: string;
  modified: string;
  url: string;
  icon: string;
  sidecarUrl?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getEmojiIcon(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.includes("inky") || lower.includes("octopus")) return "🐙";
  if (lower.includes("bunny") || lower.includes("rabbit")) return "🐰";
  if (lower.includes("eagle") || lower.includes("bird")) return "🦅";
  if (lower.includes("mrsmeow")) return "🐈‍⬛";
  if (lower.includes("mrmeow") || lower.includes("cat")) return "🐈️";
  if (lower.includes("alien")) return "👾";
  if (lower.includes("bandit") || lower.includes("raccoon")) return "🦝";
  if (lower.includes("ellie") || lower.includes("elephant")) return "🐘";
  if (lower.includes("waddles") || lower.includes("penguin")) return "🐧";
  if (lower.includes("poodles") || lower.includes("dog")) return "🐩";
  if (lower.includes("milo") || lower.includes("monkey")) return "🐒";
  if (lower.includes("heart")) return "💕";
  if (lower.includes("sparkle")) return "✨";
  return "🧸";
}

function formatDisplayName(filename: string): string {
  return filename
    .replace(/\.glb$/i, "")
    .replace(/_min$/i, "")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

async function getGlbModels(): Promise<ModelItem[]> {
  try {
    const files = await readdir(GLB_DIR);
    const glbFiles = files.filter((f) => f.toLowerCase().endsWith(".glb"));

    const sidecarFiles = await readdir(SIDECAR_DIR).catch(() => [] as string[]);
    const sidecarSet = new Set(sidecarFiles.map((s) => s.toLowerCase()));

    const models: ModelItem[] = [];
    for (const f of glbFiles) {
      const fileStat = await stat(join(GLB_DIR, f));
      const base = f.replace(/\.glb$/i, "").replace(/_min$/i, "");
      const matchedSidecar = `${base}.sidecar.json`;
      const hasSidecar = sidecarSet.has(matchedSidecar.toLowerCase());

      models.push({
        id: base,
        filename: f,
        displayName: formatDisplayName(f),
        sizeBytes: fileStat.size,
        sizeFormatted: formatBytes(fileStat.size),
        modified: fileStat.mtime.toISOString(),
        url: `/glb/${encodeURIComponent(f)}`,
        icon: getEmojiIcon(f),
        sidecarUrl: hasSidecar ? `/sidecar/${matchedSidecar}` : undefined
      });
    }

    return models.sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (err) {
    console.error("Error reading glb dir:", err);
    return [];
  }
}

async function getSidecarsList() {
  try {
    const files = await readdir(SIDECAR_DIR);
    return files.filter(f => f.endsWith('.sidecar.json') || f.endsWith('.json'));
  } catch {
    return [];
  }
}

async function getLevelsManifest() {
  try {
    const manifestPath = join(LEVELS_DIR, "manifest.json");
    const file = Bun.file(manifestPath);
    if (await file.exists()) {
      return await file.json();
    }
  } catch (err) {
    console.error("Error reading levels manifest:", err);
  }
  return {
    worlds: [
      {
        id: "world_1",
        number: 1,
        title: "Toybox Playground & Acrobatics",
        icon: "🌍",
        levels: [
          { id: "Level 1-1", file: "levels/1-1.json", title: "Playground", icon: "🐙", desc: "Ground blocks, bouncy cushions & companion sandbox." }
        ]
      }
    ]
  };
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);

    // CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    // API: List models
    if (url.pathname === "/api/models") {
      const models = await getGlbModels();
      return Response.json(models, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "no-cache",
        },
      });
    }

    // API: List sidecars
    if (url.pathname === "/api/sidecars") {
      const list = await getSidecarsList();
      return Response.json(list, {
        headers: { "Access-Control-Allow-Origin": "*" }
      });
    }

    // API: Read/write single sidecar
    if (url.pathname === "/api/sidecar") {
      const id = url.searchParams.get("id");
      if (req.method === "GET") {
        if (!id) return new Response("Missing id param", { status: 400 });
        const cleanId = basename(id).replace(/\.sidecar\.json$/, "").replace(/\.json$/, "");
        const filePath = join(SIDECAR_DIR, `${cleanId}.sidecar.json`);
        const file = Bun.file(filePath);
        if (await file.exists()) {
          return new Response(file, {
            headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
          });
        }
        return new Response("Sidecar not found", { status: 404 });
      }

      if (req.method === "POST") {
        try {
          const body = await req.json();
          const data = body.data || body;
          let targetId = body.id || id;
          const oldId = body.oldId || id || targetId;

          // If target GLB file is specified in data, synchronize ID to match target GLB
          if (data.glb && typeof data.glb === 'string') {
            const glbBase = basename(data.glb).replace(/\.glb$/i, "").replace(/_min$/i, "");
            if (glbBase) {
              targetId = glbBase;
            }
          }

          const cleanId = basename(targetId).replace(/\.sidecar\.json$/, "").replace(/\.json$/, "");
          const cleanOldId = basename(oldId).replace(/\.sidecar\.json$/, "").replace(/\.json$/, "");

          // Ensure sidecar.glb references the synchronized GLB path
          const glbFilename = `${cleanId}_min.glb`;
          data.glb = `glb/${glbFilename}`;

          // Write updated sidecar
          const filePath = join(SIDECAR_DIR, `${cleanId}.sidecar.json`);
          await writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");

          // If renamed and source GLB exists, copy to target GLB if target does not yet exist
          const oldGlbPath = join(GLB_DIR, `${cleanOldId}_min.glb`);
          const newGlbPath = join(GLB_DIR, glbFilename);
          let glbCloned = false;
          if (cleanId !== cleanOldId) {
            const oldGlbFile = Bun.file(oldGlbPath);
            const newGlbFile = Bun.file(newGlbPath);
            if (await oldGlbFile.exists() && !(await newGlbFile.exists())) {
              await copyFile(oldGlbPath, newGlbPath);
              glbCloned = true;
            }
          }

          return Response.json({
            success: true,
            id: cleanId,
            filename: glbFilename,
            sidecarFilename: `${cleanId}.sidecar.json`,
            renamed: cleanId !== cleanOldId,
            glbCloned
          }, {
            headers: { "Access-Control-Allow-Origin": "*" }
          });
        } catch (err: any) {
          return Response.json({ success: false, error: `Failed to save sidecar: ${err.message}` }, {
            status: 500,
            headers: { "Access-Control-Allow-Origin": "*" }
          });
        }
      }
    }

    // API: List worlds and levels catalog
    if (url.pathname === "/api/levels") {
      const manifest = await getLevelsManifest();
      return Response.json(manifest, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "no-cache",
        },
      });
    }

    // API: Read/write level JSON (supports ?id=1-1 or ?file=levels/1-1.json or default level.json)
    if (url.pathname === "/api/level") {
      const fileParam = url.searchParams.get("file");
      const idParam = url.searchParams.get("id");

      let targetPath = join(PUBLIC_DIR, "level.json");
      if (fileParam) {
        const cleanFile = fileParam.replace(/\.\./g, "").replace(/^\/+/, "");
        targetPath = join(PUBLIC_DIR, cleanFile);
      } else if (idParam) {
        const cleanId = idParam.replace(/^(Level\s*|_)/i, "").replace(/[^0-9_-]/g, "");
        const possiblePath = join(LEVELS_DIR, `${cleanId}.json`);
        const possibleFile = Bun.file(possiblePath);
        if (await possibleFile.exists()) {
          targetPath = possiblePath;
        }
      }

      if (req.method === "GET") {
        const file = Bun.file(targetPath);
        if (await file.exists()) {
          return new Response(file, {
            headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
          });
        }
        const defaultFile = Bun.file(join(PUBLIC_DIR, "level.json"));
        return new Response(defaultFile, {
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
        });
      }

      if (req.method === "POST") {
        try {
          const body = await req.json();
          await writeFile(targetPath, JSON.stringify(body.data || body, null, 2), "utf-8");
          if (targetPath.endsWith("1-1.json")) {
            await writeFile(join(PUBLIC_DIR, "level.json"), JSON.stringify(body.data || body, null, 2), "utf-8").catch(() => {});
          }
          return Response.json({ success: true, path: targetPath }, {
            headers: { "Access-Control-Allow-Origin": "*" }
          });
        } catch (err: any) {
          return new Response(`Failed to save level: ${err.message}`, { status: 500 });
        }
      }
    }

    // API: Convert Emoji or SVG into 3D GLB + Sidecar (svg2glb UI interface & Re-Forge)
    if (url.pathname === "/api/convert" && req.method === "POST") {
      try {
        const payload = await req.json();
        const sidecarPayload = payload.sidecar;
        const input = payload.input || payload.emoji || payload.svg || sidecarPayload?.emoji || sidecarPayload?.svg;
        if (!input) {
          return Response.json({ success: false, error: "Missing input (emoji or svg)" }, {
            status: 400,
            headers: { "Access-Control-Allow-Origin": "*" }
          });
        }

        // Merge extrusion and material options from payload or sidecar
        const options = {
          ...(sidecarPayload?.extrusion || {}),
          ...(sidecarPayload?.material || {}),
          ...(payload.options || {})
        };

        // Determine target filename and ID
        let rawName = payload.name || sidecarPayload?.name || "custom_toy";
        if (sidecarPayload?.glb && typeof sidecarPayload.glb === 'string') {
          const glbBase = basename(sidecarPayload.glb).replace(/\.glb$/i, "").replace(/_min$/i, "");
          if (glbBase) rawName = glbBase;
        }

        const safeName = rawName
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "_")
          .replace(/_+/g, "_");

        const glbFilename = `${safeName}_min.glb`;
        const glbFilePath = join(GLB_DIR, glbFilename);

        console.log(`[API /convert] Generating 3D Toy for "${input}" -> ${glbFilename} (tech: ${options.technique || 'smooth-vinyl'}, depth: ${options.depthScale || 0.28})`);
        const result = await generateToyGLB(input, {
          ...options,
          name: payload.name || sidecarPayload?.name || options.name
        });

        // Write GLB
        await writeFile(glbFilePath, result.buffer);

        // Update or generate sidecar
        const sidecarData = sidecarPayload || {
          name: payload.name || "Custom Toy",
          emoji: typeof input === 'string' && input.length < 10 ? input : undefined,
          glb: `glb/${glbFilename}`,
          naturalFacing: options.naturalFacing || "right",
          locomotion: options.locomotion || "slide",
          extrusion: {
            technique: options.technique || "smooth-vinyl",
            depthScale: options.depthScale || 0.28,
            resolution: options.resolution || 120,
            dilate: options.dilate ?? true
          },
          material: {
            style: options.style || "classic",
            roughness: options.roughness || 0.16,
            metalness: options.metalness || 0.05,
            clearcoat: options.clearcoat || 0.35,
            clearcoatRoughness: options.clearcoatRoughness || 0.1
          },
          physics: {
            jumpVelocity: 7.0,
            runJumpBoost: 0.22,
            gravity: 18.0,
            moveSpeed: 4.8,
            bounceStiffness: 150,
            bounceDamping: 11,
            landingSquash: -0.38,
            landingSquashVel: 4.2
          },
          collider: {
            type: "box",
            size: [0.85, 1.05, 0.6],
            offset: [0, 0.52, 0]
          }
        };

        // Guarantee synced GLB reference and updated extrusion/material
        sidecarData.glb = `glb/${glbFilename}`;
        if (!sidecarData.extrusion) sidecarData.extrusion = {};
        if (options.technique) sidecarData.extrusion.technique = options.technique;
        if (options.depthScale !== undefined) sidecarData.extrusion.depthScale = Number(options.depthScale);
        if (options.resolution !== undefined) sidecarData.extrusion.resolution = Number(options.resolution);
        if (options.dilate !== undefined) sidecarData.extrusion.dilate = Boolean(options.dilate);

        if (!sidecarData.material) sidecarData.material = {};
        if (options.roughness !== undefined) sidecarData.material.roughness = Number(options.roughness);
        if (options.metalness !== undefined) sidecarData.material.metalness = Number(options.metalness);
        if (options.clearcoat !== undefined) sidecarData.material.clearcoat = Number(options.clearcoat);

        const sidecarFilename = `${safeName}.sidecar.json`;
        const sidecarFilePath = join(SIDECAR_DIR, sidecarFilename);
        await writeFile(sidecarFilePath, JSON.stringify(sidecarData, null, 2), "utf-8");

        return Response.json({
          success: true,
          id: safeName,
          filename: glbFilename,
          glbUrl: `/glb/${glbFilename}`,
          sidecarUrl: `/sidecar/${sidecarFilename}`,
          sidecar: sidecarData
        }, {
          headers: { "Access-Control-Allow-Origin": "*" }
        });
      } catch (err: any) {
        console.error("API /convert error:", err);
        return Response.json({ success: false, error: `Conversion failed: ${err.message}` }, {
          status: 500,
          headers: { "Access-Control-Allow-Origin": "*" }
        });
      }
    }

    // API: Save raw GLB binary buffer (for baking custom or modified scene models)
    if (url.pathname === "/api/save-glb" && req.method === "POST") {
      try {
        const id = url.searchParams.get("id");
        if (!id) return Response.json({ success: false, error: "Missing id parameter" }, { status: 400 });
        const cleanId = basename(id).replace(/\.glb$/i, "").replace(/_min$/i, "");
        const glbFilename = `${cleanId}_min.glb`;
        const glbFilePath = join(GLB_DIR, glbFilename);
        const arrayBuffer = await req.arrayBuffer();
        if (!arrayBuffer || arrayBuffer.byteLength === 0) {
          return Response.json({ success: false, error: "Empty GLB buffer" }, { status: 400 });
        }
        await writeFile(glbFilePath, Buffer.from(arrayBuffer));
        return Response.json({
          success: true,
          id: cleanId,
          filename: glbFilename,
          glbUrl: `/glb/${glbFilename}`
        }, {
          headers: { "Access-Control-Allow-Origin": "*" }
        });
      } catch (err: any) {
        return Response.json({ success: false, error: `Failed to save GLB: ${err.message}` }, {
          status: 500,
          headers: { "Access-Control-Allow-Origin": "*" }
        });
      }
    }

    // API: Drag-and-drop upload (.glb or .svg)
    if (url.pathname === "/api/upload" && req.method === "POST") {
      try {
        const formData = await req.formData();
        const file = formData.get("file") as File;
        if (!file) {
          return new Response("No file provided", { status: 400 });
        }

        const name = file.name.toLowerCase();
        if (name.endsWith(".glb")) {
          const filePath = join(GLB_DIR, file.name);
          await Bun.write(filePath, await file.arrayBuffer());
          return Response.json({ success: true, type: "glb", filename: file.name, url: `/glb/${file.name}` });
        } else if (name.endsWith(".svg")) {
          const svgText = await file.text();
          // Convert SVG to GLB
          const baseName = file.name.replace(/\.svg$/i, "").toLowerCase().replace(/[^a-z0-9_-]/g, "_");
          const glbFilename = `${baseName}_min.glb`;
          const glbFilePath = join(GLB_DIR, glbFilename);

          const result = await generateToyGLB(svgText, { name: baseName });
          await writeFile(glbFilePath, result.buffer);

          return Response.json({
            success: true,
            type: "svg-converted",
            filename: glbFilename,
            url: `/glb/${glbFilename}`,
            id: baseName
          });
        }

        return new Response("Invalid file: must be .glb or .svg", { status: 400 });
      } catch (err) {
        return new Response(`Upload failed: ${String(err)}`, { status: 500 });
      }
    }

    // Serve GLB models with streaming & proper MIME type
    if (url.pathname.startsWith("/glb/")) {
      const filename = decodeURIComponent(url.pathname.replace(/^\/glb\//, ""));
      if (filename.includes("..") || filename.includes("/")) {
        return new Response("Forbidden", { status: 403 });
      }
      const file = Bun.file(join(GLB_DIR, filename));
      if (await file.exists()) {
        return new Response(file, {
          headers: {
            "Content-Type": "model/gltf-binary",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=3600",
          },
        });
      }
      return new Response("Model not found", { status: 404 });
    }

    // Serve Sidecar files
    if (url.pathname.startsWith("/sidecar/")) {
      const filename = decodeURIComponent(url.pathname.replace(/^\/sidecar\//, ""));
      if (filename.includes("..") || filename.includes("/")) {
        return new Response("Forbidden", { status: 403 });
      }
      const file = Bun.file(join(SIDECAR_DIR, filename));
      if (await file.exists()) {
        return new Response(file, {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-cache",
          },
        });
      }
      return new Response("Sidecar not found", { status: 404 });
    }

    // Serve Stripped-Down 2.5D Stage & Scene Viewer
    if (url.pathname === "/stage" || url.pathname === "/stage.html") {
      const stageFile = Bun.file(join(PUBLIC_DIR, "stage.html"));
      if (await stageFile.exists()) {
        return new Response(stageFile, {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
    }

    // Serve Consolidated Studio Lab (index.html is default view)
    if (url.pathname === "/" || url.pathname === "/index.html") {
      const studioFile = Bun.file(join(PUBLIC_DIR, "index.html"));
      if (await studioFile.exists()) {
        return new Response(studioFile, {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
    }

    // Backward-compatibility redirect for /viewer or /viewer.html -> /
    if (url.pathname === "/viewer" || url.pathname === "/viewer.html") {
      return Response.redirect("/", 302);
    }

    // Fallback: static files
    const staticPath = join(PUBLIC_DIR, url.pathname.slice(1));
    const staticFile = Bun.file(staticPath);
    if (await staticFile.exists()) {
      return new Response(staticFile);
    }

    return new Response("Not Found", { status: 404 });
  },
});

console.log(`\n======================================================`);
console.log(`🧸 GEL Studio & 2.5D Stage Server running with Bun!`);
console.log(`✨ Studio Lab:   http://localhost:${server.port}/`);
console.log(`🎮 2.5D Stage:   http://localhost:${server.port}/stage.html`);
console.log(`📁 Serving .glb from:     ${GLB_DIR}`);
console.log(`🗂️ Serving sidecars from: ${SIDECAR_DIR}`);
console.log(`======================================================\n`);
