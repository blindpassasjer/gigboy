/**
 * Takes the place a photo was taken out of its file. Phones write it into every picture, and a press
 * kit's photos are for anyone with the link: a rehearsal at home would give the address away. Only
 * the location goes; the picture itself, its rotation and its credits stay as they are.
 */

const GPS_TAG = 0x8825;
/** Bytes per value of each TIFF field type, by type number. */
const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

/** Wipes the GPS fields of the Exif data (a TIFF structure) at `start`. */
function wipeExifLocation(file: Buffer, start: number): void {
  const little = file.toString('latin1', start, start + 2) === 'II';
  const u16 = (at: number) => (little ? file.readUInt16LE(at) : file.readUInt16BE(at));
  const u32 = (at: number) => (little ? file.readUInt32LE(at) : file.readUInt32BE(at));
  const fits = (at: number, length: number) => at >= start && at + length <= file.length;
  /** Where the 12-byte fields of the directory at `at` are. */
  const fields = (at: number) => {
    if (!fits(at, 2)) return [];
    const count = Math.min(u16(at), Math.floor((file.length - at - 2) / 12));
    return Array.from({ length: count }, (_, i) => at + 2 + i * 12);
  };
  if (!fits(start, 8)) return;
  for (const field of fields(start + u32(start + 4))) {
    if (u16(field) !== GPS_TAG) continue;
    const directory = start + u32(field + 8);
    for (const gps of fields(directory)) {
      const length = (TYPE_SIZES[u16(gps + 2)] ?? 0) * u32(gps + 4);
      const value = start + u32(gps + 8);
      // Short values sit in the field itself.
      if (length > 4 && fits(value, length)) file.fill(0, value, value + length);
      file.fill(0, gps, gps + 12);
    }
    if (fits(directory, 2)) file.fill(0, directory, directory + 2); // no fields left
  }
}

const isTiff = (file: Buffer, at: number) => ['II*\0', 'MM\0*'].includes(file.toString('latin1', at, at + 4));

/** PNG: the chunks that can hold a location are left out whole. */
function pngWithoutLocation(file: Buffer): Buffer {
  const kept = [file.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= file.length) {
    const end = at + 12 + file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const text = ['iTXt', 'tEXt', 'zTXt'].includes(type) ? file.toString('latin1', at + 8, at + 40) : '';
    if (type !== 'eXIf' && !/^(XML:com\.adobe\.xmp|Raw profile type )/.test(text)) kept.push(file.subarray(at, end));
    at = end;
  }
  kept.push(file.subarray(at)); // the end of a damaged file
  return Buffer.concat(kept);
}

/** A copy of an image file (JPEG, PNG, WebP or GIF) without the location it was taken at. */
export function withoutLocation(original: Buffer): Buffer {
  if (original.toString('latin1', 1, 4) === 'PNG') return pngWithoutLocation(original);
  const file = Buffer.from(original);

  if (file.toString('latin1', 0, 4) === 'RIFF') {
    for (let at = 12; at + 8 <= file.length;) {
      const size = file.readUInt32LE(at + 4);
      if (file.toString('latin1', at, at + 4) === 'EXIF' && isTiff(file, at + 8)) wipeExifLocation(file, at + 8);
      at += 8 + size + (size % 2);
    }
  }
  // Searched for rather than read from the top: a phone's JPEG can have more pictures after the first.
  for (let at = file.indexOf('Exif\0\0', 0, 'latin1'); at >= 0; at = file.indexOf('Exif\0\0', at + 6, 'latin1')) {
    if (isTiff(file, at + 6)) wipeExifLocation(file, at + 6);
  }
  // XMP is XML text: exif:GPSLatitude="59,54.0N", or the same as an element. Blanked at its length.
  if (file.includes('GPS')) {
    const blank = (found: string) => ' '.repeat(found.length);
    const text = file.toString('latin1')
      .replace(/\b[\w-]{1,20}:GPS\w{1,40}\s{0,9}=\s{0,9}(?:"[^"<>]{0,200}"|'[^'<>]{0,200}')/g, blank)
      .replace(/<([\w-]{1,20}:GPS\w{1,40})>[^<>]{0,200}<\/\1>/g, blank);
    return Buffer.from(text, 'latin1');
  }
  return file;
}
