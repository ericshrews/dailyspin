/**
 * Extracts a vibrant dominant RGB string ("r, g, b") from an image URL for the
 * Dark Vinyl Studio ambient glow, falling back gracefully on CORS restrictions.
 */
export async function extractAmbientColor(
  imageUrl?: string,
  fallbackRgb = '217, 119, 6',
): Promise<string> {
  if (!imageUrl) return fallbackRgb;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 24;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallbackRgb);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          // Ignore near-black and near-white pixels for richer ambient tint
          const brightness = (r + g + b) / 3;
          if (brightness < 30 || brightness > 235) continue;

          rSum += r;
          gSum += g;
          bSum += b;
          count += 1;
        }

        if (count === 0) {
          resolve(fallbackRgb);
          return;
        }

        const r = Math.round(rSum / count);
        const g = Math.round(gSum / count);
        const b = Math.round(bSum / count);
        resolve(`${r}, ${g}, ${b}`);
      } catch {
        resolve(fallbackRgb);
      }
    };
    img.onerror = () => resolve(fallbackRgb);
    img.src = imageUrl;
  });
}
