const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

let cachedNapiCanvas = null;

/**
 * Provides an environment-agnostic Canvas & Image API:
 * In the browser, uses native DOM HTMLCanvasElement and Image.
 * In headless Bun/Node, dynamically imports @napi-rs/canvas.
 */
export async function getCanvasBackend() {
  if (isBrowser) {
    return {
      isBrowser: true,
      createCanvas: (w, h) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
      },
      loadImage: (src) => {
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = (e) => reject(new Error(`Failed to load image: ${src}`));
          img.src = src;
        });
      }
    };
  }

  if (!cachedNapiCanvas) {
    try {
      cachedNapiCanvas = await import('@napi-rs/canvas');
      const dummy = cachedNapiCanvas.createCanvas(1, 1);
      delete dummy.constructor.prototype.data;
    } catch (err) {
      throw new Error(`@napi-rs/canvas is required for headless SVG rasterization: ${err.message}`);
    }
  }

  return {
    isBrowser: false,
    createCanvas: cachedNapiCanvas.createCanvas,
    loadImage: cachedNapiCanvas.loadImage
  };
}
