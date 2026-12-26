import { createLucideIcon } from 'lucide-react';

// Lucide has no tuning fork, so draw one in its 24x24 stroke style:
// two tines joined by a U at the bottom, then a stem down to a ball at the end.
const TuningFork = createLucideIcon('tuning-fork', [
  ['path', { d: 'M9 2v8a3 3 0 0 0 6 0V2', key: 'tines' }],
  ['path', { d: 'M12 13v6.5', key: 'stem' }],
  ['circle', { cx: '12', cy: '21', r: '1', fill: 'currentColor', key: 'base' }],
]);

export default TuningFork;
