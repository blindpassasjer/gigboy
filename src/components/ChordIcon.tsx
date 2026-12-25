import { createLucideIcon, type IconNode } from 'lucide-react';

// Lucide has no chord symbol, so draw one in its 24x24 stroke style: a chord as
// written on a staff, three stacked noteheads on one stem. Notation rather than
// a fretboard grid, because the chord finder covers guitar, ukulele and piano.
const noteHead = (cy: number, key: string): IconNode[number] =>
  ['ellipse', {
    cx: '9', cy: String(cy), rx: '3', ry: '1.9',
    transform: `rotate(-20 9 ${cy})`,
    fill: 'currentColor', stroke: 'none', key,
  }];

const ChordIcon = createLucideIcon('chord', [
  noteHead(20, 'root'),
  noteHead(13.5, 'third'),
  noteHead(7, 'fifth'),
  ['path', { d: 'M11.9 19.5V1.5', key: 'stem' }],
]);

export default ChordIcon;
