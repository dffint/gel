const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

/**
 * Converts a Unicode emoji (including skin tones and ZWJ sequences) into Twemoji hex format.
 */
export function emojiToHex(emoji) {
  return Array.from(emoji)
    .map((c) => c.codePointAt(0).toString(16))
    .filter((x) => x !== 'fe0f')
    .join('-');
}

/**
 * Resolves an SVG or Emoji source into an actionable type:
 * file, url, twemoji, or raw inline svg_string.
 */
export function resolveSvgSource(input) {
  if (!input || typeof input !== 'string') {
    throw new Error(`Invalid SVG/emoji input: ${input}`);
  }
  const trimmed = input.trim();

  // 1. Raw inline SVG string
  if (trimmed.startsWith('<svg') || trimmed.includes('<svg')) {
    return { type: 'svg_string', data: trimmed, name: 'custom_svg' };
  }

  // 2. Data URL
  if (trimmed.startsWith('data:image/svg+xml')) {
    return { type: 'url', data: trimmed, name: 'data_svg' };
  }

  // 3. HTTP or HTTPS URL
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    const filename = trimmed.split('/').pop()?.replace(/\.svg.*$/, '') || 'url_svg';
    return { type: 'url', data: trimmed, name: filename };
  }

  // 4. Local file path check in Node/Bun environment
  if (!isBrowser && typeof process !== 'undefined') {
    try {
      const nodeRequire = globalThis.require || (typeof require !== 'undefined' ? require : null);
      if (nodeRequire) {
        const { existsSync, statSync } = nodeRequire('fs');
        const { resolve, basename, extname } = nodeRequire('path');
        const resolvedPath = resolve(process.cwd(), trimmed);
        if (existsSync(resolvedPath) && statSync(resolvedPath).isFile()) {
          return {
            type: 'file',
            data: resolvedPath,
            name: basename(resolvedPath, extname(resolvedPath))
          };
        }
      }
    } catch (_) {}
  }

  // 5. Explicit relative or absolute path ending in .svg
  if (trimmed.endsWith('.svg') || trimmed.includes('/')) {
    const filename = trimmed.split('/').pop()?.replace(/\.svg$/, '') || 'file_svg';
    return { type: isBrowser ? 'url' : 'file', data: trimmed, name: filename };
  }

  // 6. Unicode Emoji character (e.g. 🐙, 🐱, 🐘)
  if (/\p{Extended_Pictographic}/u.test(trimmed)) {
    const hex = emojiToHex(trimmed);
    return {
      type: 'twemoji',
      hex,
      data: `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${hex}.svg`,
      name: hex
    };
  }

  // 7. Twemoji hex code (e.g. '1f419', '1f408')
  const cleanHex = trimmed.toLowerCase().replace(/^u\+/, '').replace(/\.svg$/, '');
  return {
    type: 'twemoji',
    hex: cleanHex,
    data: `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${cleanHex}.svg`,
    name: cleanHex
  };
}

/**
 * Loads an SVG Image into the designated backend.
 */
export async function loadSvgImage(source, backend) {
  if (backend.isBrowser) {
    let srcUrl = source.data;
    if (source.type === 'svg_string') {
      srcUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source.data);
    }
    return await backend.loadImage(srcUrl);
  }

  // Headless environment (Bun / Node)
  if (source.type === 'file') {
    const { readFileSync } = await import('fs');
    const buf = readFileSync(source.data);
    return await backend.loadImage(buf);
  }

  if (source.type === 'svg_string') {
    return await backend.loadImage(Buffer.from(source.data, 'utf-8'));
  }

  if (source.data.startsWith('http://') || source.data.startsWith('https://')) {
    try {
      const resp = await fetch(source.data);
      if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
      const buf = Buffer.from(await resp.arrayBuffer());
      return await backend.loadImage(buf);
    } catch (_) {
      return await backend.loadImage(source.data);
    }
  }

  return await backend.loadImage(source.data);
}

/**
 * Loads and parses a sidecar configuration if a file path, URL, or object is provided.
 */
export async function loadSidecar(sidecarInput) {
  if (!sidecarInput) return null;
  if (typeof sidecarInput === 'object') return sidecarInput;

  if (typeof sidecarInput === 'string') {
    if (!isBrowser && typeof process !== 'undefined') {
      try {
        const nodeRequire = globalThis.require || (typeof require !== 'undefined' ? require : null);
        if (nodeRequire) {
          const { readFileSync, existsSync } = nodeRequire('fs');
          const { resolve } = nodeRequire('path');
          const candidates = [
            resolve(process.cwd(), sidecarInput),
            resolve(process.cwd(), 'sidecar', sidecarInput),
            resolve(process.cwd(), 'sidecar', `${sidecarInput}.sidecar.json`),
            resolve(process.cwd(), `${sidecarInput}.sidecar.json`)
          ];
          for (const cand of candidates) {
            if (existsSync(cand)) {
              return JSON.parse(readFileSync(cand, 'utf-8'));
            }
          }
        }
      } catch (err) {
        console.warn(`[loadSidecar] Failed reading sidecar file ${sidecarInput}:`, err.message);
      }
    } else {
      try {
        const resp = await fetch(sidecarInput);
        if (resp.ok) return await resp.json();
      } catch (err) {
        console.warn(`[loadSidecar] Failed fetching sidecar ${sidecarInput}:`, err.message);
      }
    }
  }
  return null;
}
