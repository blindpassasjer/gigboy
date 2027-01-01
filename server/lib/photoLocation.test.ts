// @vitest-environment node
import { crc32, deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { withoutLocation } from './photoLocation.js';

const exif = {
  IFD0: { Copyright: 'Photo: Kari' },
  IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '59/1 54/1 1234/100', GPSLongitudeRef: 'E', GPSLongitude: '10/1 45/1 4321/100' },
};
const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" exif:GPSLatitude="59,54.2N" dc:format="kept"><exif:GPSLongitude>10,45.7E</exif:GPSLongitude></rdf:Description></rdf:RDF></x:xmpmeta>`;
const picture = () => sharp({ create: { width: 40, height: 20, channels: 3, background: 'teal' } })
  .withMetadata({ orientation: 6 }).withExifMerge(exif).withXmp(xmp);
const pixels = (file: Buffer) => sharp(file).raw().toBuffer();

/** The seconds of the latitude, as the file holds them in either byte order. */
const hasPlace = (file: Buffer) => {
  const little = Buffer.alloc(8);
  little.writeUInt32LE(1234, 0);
  little.writeUInt32LE(100, 4);
  const big = Buffer.alloc(8);
  big.writeUInt32BE(1234, 0);
  big.writeUInt32BE(100, 4);
  return file.includes(little) || file.includes(big) || file.includes('59,54.2N') || file.includes('10,45.7E');
};

describe('withoutLocation', () => {
  it.each(['jpeg', 'webp'] as const)('takes only the place out of a %s', async (format) => {
    const file = await picture()[format]().toBuffer();
    expect(hasPlace(file)).toBe(true);
    const clean = withoutLocation(file);
    expect(hasPlace(clean)).toBe(false);
    expect(clean.length).toBe(file.length);
    const { orientation, exif: left, xmp: text } = await sharp(clean).metadata();
    expect(orientation).toBe(6);
    expect(left?.includes('Photo: Kari')).toBe(true);
    expect(text?.includes('dc:format="kept"')).toBe(true);
    expect(await pixels(clean)).toEqual(await pixels(file));
  });

  it('takes it out of a png', async () => {
    const file = await picture().png().toBuffer();
    expect(hasPlace(file)).toBe(true);
    const clean = withoutLocation(file);
    expect(hasPlace(clean)).toBe(false);
    expect((await sharp(clean).metadata()).exif).toBeUndefined();
    expect(await pixels(clean)).toEqual(await pixels(file));
  });

  it('leaves out the packed form ImageMagick writes into a png', async () => {
    const file = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'teal' } }).png().toBuffer();
    const body = Buffer.concat([Buffer.from('zTXtRaw profile type exif\0\0'), deflateSync('place')]);
    const chunk = Buffer.alloc(body.length + 8);
    chunk.writeUInt32BE(body.length - 4, 0);
    body.copy(chunk, 4);
    chunk.writeUInt32BE(crc32(body), body.length + 4);
    expect(withoutLocation(Buffer.concat([file.subarray(0, 33), chunk, file.subarray(33)]))).toEqual(file);
  });

  it('returns pictures without one, and damaged ones, as they are', async () => {
    const plain = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'teal' } }).jpeg().toBuffer();
    expect(withoutLocation(plain)).toEqual(plain);
    const file = await picture().jpeg().toBuffer();
    for (let length = 0; length < file.length; length += 7) {
      expect(withoutLocation(file.subarray(0, length)).length).toBe(length);
    }
    const nonsense = Buffer.from(file);
    nonsense.fill(0xff, file.indexOf('Exif') + 14, file.indexOf('Exif') + 60);
    expect(() => withoutLocation(nonsense)).not.toThrow();
  });
});
