import { createLucideIcon, type IconNode } from 'lucide-react';

// Lucide has no chord symbol, so draw a small chord diagram in its 24x24 style: a thick nut,
// four strings, one fret and two fingers. The thin strings keep it from clotting at 13px.
const finger = (cx: number, cy: number, key: string): IconNode[number] =>
  ['circle', { cx: String(cx), cy: String(cy), r: '2.6', fill: 'currentColor', stroke: 'none', key }];

const ChordIcon = createLucideIcon('chord', [
  ['path', { d: 'M3 3.5h18', strokeWidth: '3', key: 'nut' }],
  ['path', { d: 'M3 4v17.5M9 4v17.5M15 4v17.5M21 4v17.5M3 12.5h18', strokeWidth: '1.3', key: 'neck' }],
  finger(15, 8.3, 'finger-1'),
  finger(9, 17.3, 'finger-2'),
]);

export default ChordIcon;
