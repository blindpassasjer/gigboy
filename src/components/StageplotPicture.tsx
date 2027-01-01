import type { StageplotItem } from '../types';
import {
  STAGEPLOT_RISER_ASPECT,
  STAGEPLOT_RISER_WIDTH,
  stageplotIsOutputKind,
  stageplotItemBadge,
  stageplotItemBadgeSide,
  stageplotItemCaption,
  stageplotItemDisplayScale,
} from '../lib/stageplotIcons';
import { useTranslation } from 'react-i18next';

const WIDTH = 1600;
const HEIGHT = 900;
const FRONT = 86;
const INK = '#111';

/** The icons' own shapes, by kind, without the <svg> around them. */
const SHAPES = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/stageplot-icons/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)
    .map(([path, svg]) => [path.replace(/^.*\/|\.svg$/g, ''), svg.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '')]),
);

function Item({ item, index, items }: { item: StageplotItem; index: number; items: StageplotItem[] }) {
  const x = item.x * WIDTH;
  const y = item.y * HEIGHT;
  const turn = item.rotation ? `rotate(${item.rotation} ${x} ${y})` : undefined;

  if (item.kind === 'riser') {
    const width = STAGEPLOT_RISER_WIDTH * WIDTH * stageplotItemDisplayScale(item);
    const height = width / STAGEPLOT_RISER_ASPECT;
    return (
      <g transform={turn}>
        <rect x={x - width / 2} y={y - height / 2} width={width} height={height} rx={4} fill="#fff" stroke="#555" strokeWidth={2.5} />
        <text x={x - width / 2 + 12} y={y + height / 2 - 12} fontSize={22} fill="#555">{item.label}</text>
      </g>
    );
  }

  const size = 0.056 * WIDTH * stageplotItemDisplayScale(item);
  const caption = stageplotItemCaption(item);
  const badge = stageplotItemBadge(item, index);
  const badgeWidth = Math.max(40, badge.value.length * 14 + 18);
  const badgeX = x + (stageplotItemBadgeSide(item, items) === 'left' ? -1 : 1) * (size / 2 + 6);
  const badgeY = y - size / 2 + 4;
  const isInput = badge.isChannel && !stageplotIsOutputKind(item.kind);
  return (
    <g>
      <svg
        x={x - size / 2}
        y={y - size / 2}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        overflow="visible"
      >
        <g
          transform={item.rotation ? `rotate(${item.rotation} 12 12)` : undefined}
          // The shapes are the app's own files, never something a user wrote.
          dangerouslySetInnerHTML={{ __html: SHAPES[item.kind] ?? SHAPES.custom }}
        />
      </svg>
      {[caption.name, caption.player].filter(Boolean).map((line, row) => (
        <text
          key={row}
          x={x}
          y={y + size / 2 + 24 + row * 26}
          textAnchor="middle"
          fontSize={24}
          fontWeight={row === 0 ? 600 : 400}
          fill={row === 0 ? INK : '#555'}
          stroke="#fff"
          strokeWidth={5}
          paintOrder="stroke"
        >
          {line}
        </text>
      ))}
      {item.noChannel ? null : (
        <>
          <rect
            x={badgeX - badgeWidth / 2}
            y={badgeY - 20}
            width={badgeWidth}
            height={40}
            rx={isInput ? 20 : 7}
            fill={isInput ? INK : '#fff'}
            stroke={isInput ? '#fff' : INK}
            strokeWidth={3}
            strokeDasharray={badge.isChannel ? undefined : '5 4'}
          />
          <text x={badgeX} y={badgeY + 9} textAnchor="middle" fontSize={25} fontWeight={700} fill={isInput ? '#fff' : INK}>
            {badge.value}
          </text>
        </>
      )}
    </g>
  );
}

/**
 * The stage as one black and white picture, for the engineer's sheet and the ZIP. Inputs have filled
 * round numbers and monitor mixes outlined square ones, so they can be told apart without colour.
 */
export default function StageplotPicture({ items }: { items: StageplotItem[] }) {
  const { t } = useTranslation();
  const entries = items.map((item, index) => ({ item, index }));
  const edge = HEIGHT - FRONT;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label={t('rider.stagePlot')}
      color={INK}
      fontFamily="Inter, system-ui, -apple-system, 'Segoe UI', Arial, sans-serif"
    >
      <rect x={1.5} y={1.5} width={WIDTH - 3} height={HEIGHT - 3} fill="#fff" stroke={INK} strokeWidth={3} />
      <line x1={0} x2={WIDTH} y1={edge} y2={edge} stroke={INK} strokeWidth={2} strokeDasharray="8 6" />
      <text x={24} y={edge + 52} fontSize={24} fill="#555">{t('stageplot.stageRight')}</text>
      <text x={WIDTH / 2} y={edge + 53} fontSize={28} fontWeight={700} textAnchor="middle" fill={INK}>{t('stageplot.audience')}</text>
      <text x={WIDTH - 24} y={edge + 52} fontSize={24} textAnchor="end" fill="#555">{t('stageplot.stageLeft')}</text>
      {entries.filter(({ item }) => item.kind === 'riser').map(({ item, index }) => <Item key={item.id} item={item} index={index} items={items} />)}
      {entries.filter(({ item }) => item.kind !== 'riser').map(({ item, index }) => <Item key={item.id} item={item} index={index} items={items} />)}
    </svg>
  );
}
