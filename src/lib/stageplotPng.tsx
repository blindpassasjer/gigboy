import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { StageplotItem } from '../types';
import StageplotPicture from '../components/StageplotPicture';

/** The stage plot as a PNG file, for the rider's ZIP. */
export async function stageplotPng(items: StageplotItem[]): Promise<Blob> {
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(<StageplotPicture items={items} />));
  const svg = host.querySelector('svg');
  const markup = svg ? new XMLSerializer().serializeToString(svg) : '';
  root.unmount();

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d')?.drawImage(image, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The stage plot picture could not be made.'))), 'image/png');
  });
}
