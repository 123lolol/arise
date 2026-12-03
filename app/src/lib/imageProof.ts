// Client-side photo proof helpers:
// 1. Random human-readable challenge code (e.g. "K7-42")
// 2. JPEG resize/compression (keeps free-tier Supabase storage tiny)
// 3. 64-bit dHash perceptual image hash to detect reused proof photos

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // excludes I/O to avoid handwriting confusion

export function generateChallengeCode(): string {
  const l1 = LETTERS[Math.floor(Math.random() * LETTERS.length)];
  const l2 = LETTERS[Math.floor(Math.random() * LETTERS.length)];
  const num = Math.floor(10 + Math.random() * 90);
  return `${l1}${l2}-${num}`;
}

export interface ProcessedProofImage {
  blob: Blob;
  dataUrl: string;
  phash: string;
  sizeKb: number;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** 64-bit difference hash (dHash) over a 9x8 grayscale downsample. */
function computeDHash(img: HTMLImageElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '0'.repeat(16);
  ctx.drawImage(img, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);
  const gray = (x: number, y: number) => {
    const i = (y * 9 + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };
  let hex = '';
  let nibble = 0;
  let bits = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      nibble = (nibble << 1) | (gray(x, y) > gray(x + 1, y) ? 1 : 0);
      bits++;
      if (bits === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }
  return hex;
}

export async function processProofFile(file: File, maxDim = 1024): Promise<ProcessedProofImage> {
  const img = await loadImage(file);
  const phash = computeDHash(img);

  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))), 'image/jpeg', 0.78),
  );

  return {
    blob,
    dataUrl,
    phash,
    sizeKb: Math.round(blob.size / 1024),
  };
}
