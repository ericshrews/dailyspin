export interface AlbumPalette {
  /** Primary vibrant RGB triplet ("r, g, b") */
  primary: string;
  /** Distinct secondary hue RGB triplet ("r, g, b") for multi-stop wash */
  secondary: string;
  /** High-legibility dark-mode accent hex derived from the album cover */
  accentHex: string;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbStrToHexForDark(rgbStr: string): string {
  const parts = rgbStr.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return '#eb6b47';
  }
  const [h, s, l] = rgbToHsl(parts[0], parts[1], parts[2]);
  // Lift brightness and keep saturation tasteful so text & borders pop cleanly on #09080c
  const liftedL = Math.min(0.74, Math.max(0.58, l));
  const liftedS = Math.min(0.82, Math.max(0.45, s));
  return hslToHex(h, liftedS, liftedL);
}

function defaultPalette(fallbackRgb: string): AlbumPalette {
  const parts = fallbackRgb.split(',').map((s) => Number(s.trim()));
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    const [h, s, l] = rgbToHsl(parts[0], parts[1], parts[2]);
    const shiftedH = (h + 38) % 360;
    const secHex = hslToHex(shiftedH, Math.min(0.75, Math.max(0.4, s)), Math.min(0.62, Math.max(0.42, l)));
    const sr = parseInt(secHex.slice(1, 3), 16);
    const sg = parseInt(secHex.slice(3, 5), 16);
    const sb = parseInt(secHex.slice(5, 7), 16);
    return {
      primary: fallbackRgb,
      secondary: `${sr}, ${sg}, ${sb}`,
      accentHex: rgbStrToHexForDark(fallbackRgb),
    };
  }
  return {
    primary: '235, 107, 71',
    secondary: '232, 168, 56',
    accentHex: '#eb6b47',
  };
}

/**
 * Extracts a hue-bucketed, saturation-weighted multi-stop palette from an album cover
 * so multi-color artwork produces vivid atmospheric gradients instead of muddy averages.
 */
export async function extractAlbumPalette(
  imageUrl?: string,
  fallbackRgb = '235, 107, 71',
): Promise<AlbumPalette> {
  const fallback = defaultPalette(fallbackRgb);
  if (!imageUrl) return fallback;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 32;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // 12 hue buckets (30° each) weighted by saturation & mid-lightness
        const buckets = Array.from({ length: 12 }, () => ({
          weight: 0,
          r: 0,
          g: 0,
          b: 0,
        }));

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 0.14 || l > 0.88) continue;

          // Favor saturated, rich tones over flat gray/black/white areas
          const satWeight = s < 0.12 ? 0.12 : Math.pow(s, 1.5) * (1 - Math.abs(l - 0.5) * 0.9);
          const idx = Math.floor(h / 30) % 12;
          buckets[idx].weight += satWeight;
          buckets[idx].r += r * satWeight;
          buckets[idx].g += g * satWeight;
          buckets[idx].b += b * satWeight;
        }

        const ranked = buckets
          .map((bucket, idx) => ({ ...bucket, idx }))
          .filter((b) => b.weight > 0.25)
          .sort((a, b) => b.weight - a.weight);

        if (ranked.length === 0) {
          resolve(fallback);
          return;
        }

        const first = ranked[0];
        const primary = `${Math.round(first.r / first.weight)}, ${Math.round(first.g / first.weight)}, ${Math.round(first.b / first.weight)}`;

        // Pick a secondary bucket at least 2 buckets (~60°) away when available for lush depth
        const distinctSecond =
          ranked.find((b) => {
            const diff = Math.abs(b.idx - first.idx);
            const circularDiff = Math.min(diff, 12 - diff);
            return circularDiff >= 2;
          }) ?? ranked[1];

        let secondary = fallback.secondary;
        if (distinctSecond && distinctSecond.weight > 0.25) {
          secondary = `${Math.round(distinctSecond.r / distinctSecond.weight)}, ${Math.round(distinctSecond.g / distinctSecond.weight)}, ${Math.round(distinctSecond.b / distinctSecond.weight)}`;
        } else {
          secondary = defaultPalette(primary).secondary;
        }

        resolve({
          primary,
          secondary,
          accentHex: rgbStrToHexForDark(primary),
        });
      } catch {
        resolve(fallback);
      }
    };
    img.onerror = () => resolve(fallback);
    img.src = imageUrl;
  });
}

/**
 * Extracts a vibrant dominant RGB string ("r, g, b") from an image URL for
 * backwards compatibility with callers expecting a single RGB triplet.
 */
export async function extractAmbientColor(
  imageUrl?: string,
  fallbackRgb = '235, 107, 71',
): Promise<string> {
  const palette = await extractAlbumPalette(imageUrl, fallbackRgb);
  return palette.primary;
}
