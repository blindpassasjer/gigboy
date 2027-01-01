import sharp from 'sharp';
import { localStorageAdapter } from '../storage/localStorageAdapter.js';

export const RESIZED_WIDTHS = { small: 720, large: 1800 } as const;
export type ResizedName = keyof typeof RESIZED_WIDTHS;

const KEPT_BYTES = 32 * 1024 * 1024;

/**
 * The newest copies, kept in memory: a press kit sent to many people is opened many times, and a
 * copy is quick to make again. Holds promises, so visitors arriving together share the work.
 */
const kept = new Map<string, Promise<Buffer | null>>();
const sizes = new Map<string, number>();
let keptBytes = 0;

/** One at a time: decoding a big photo takes a lot of memory. */
let last: Promise<unknown> = Promise.resolve();

function forget(key: string) {
  keptBytes -= sizes.get(key) ?? 0;
  sizes.delete(key);
  kept.delete(key);
}

async function resize(storageKey: string, width: number): Promise<Buffer | null> {
  const file = await localStorageAdapter.read(storageKey);
  if (!file) return null;
  const chunks: Buffer[] = [];
  for await (const chunk of file.stream) chunks.push(chunk as Buffer);
  try {
    return await sharp(Buffer.concat(chunks))
      .rotate() // as the camera was held
      .resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch (error) {
    console.error('Failed to resize image:', error);
    return null;
  }
}

/** A WebP copy of a stored image, `width` pixels on its longest side, or null when none can be made. */
export function resizedImage(storageKey: string, width: number): Promise<Buffer | null> {
  const key = `${width}/${storageKey}`;
  const found = kept.get(key);
  if (found) {
    kept.delete(key);
    kept.set(key, found); // newest last
    return found;
  }
  const made = last.then(() => resize(storageKey, width));
  last = made.catch(() => undefined);
  kept.set(key, made);
  made.then((buffer) => {
    if (!buffer) { forget(key); return; }
    sizes.set(key, buffer.length);
    keptBytes += buffer.length;
    for (const oldest of kept.keys()) {
      if (keptBytes <= KEPT_BYTES) break;
      if (sizes.has(oldest)) forget(oldest);
    }
  }, () => forget(key));
  return made;
}
