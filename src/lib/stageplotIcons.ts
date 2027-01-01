import type { StageplotItem } from '../types';
import amp from '../assets/stageplot-icons/amp.svg';
import guitarAmp from '../assets/stageplot-icons/guitar-amp.svg';
import bassAmp from '../assets/stageplot-icons/bass-amp.svg';
import keyboardAmp from '../assets/stageplot-icons/keyboard-amp.svg';
import bass from '../assets/stageplot-icons/bass.svg';
import custom from '../assets/stageplot-icons/custom.svg';
import drums from '../assets/stageplot-icons/drums.svg';
import drumKick from '../assets/stageplot-icons/drum-kick.svg';
import drumSnare from '../assets/stageplot-icons/drum-snare.svg';
import drumHihat from '../assets/stageplot-icons/drum-hihat.svg';
import drumRackTom from '../assets/stageplot-icons/drum-rack-tom.svg';
import drumFloorTom from '../assets/stageplot-icons/drum-floor-tom.svg';
import drumCrash from '../assets/stageplot-icons/drum-crash.svg';
import drumRide from '../assets/stageplot-icons/drum-ride.svg';
import drumOverhead from '../assets/stageplot-icons/drum-overhead.svg';
import guitar from '../assets/stageplot-icons/guitar.svg';
import keys from '../assets/stageplot-icons/keys.svg';
import monitor from '../assets/stageplot-icons/monitor.svg';
import vocals from '../assets/stageplot-icons/vocals.svg';
import iem from '../assets/stageplot-icons/iem.svg';
import pa from '../assets/stageplot-icons/pa.svg';
import subs from '../assets/stageplot-icons/subs.svg';
import violin from '../assets/stageplot-icons/violin.svg';
import trumpet from '../assets/stageplot-icons/trumpet.svg';
import saxophone from '../assets/stageplot-icons/saxophone.svg';
import power from '../assets/stageplot-icons/power.svg';
import di from '../assets/stageplot-icons/di.svg';
import laptop from '../assets/stageplot-icons/laptop.svg';
import musicStand from '../assets/stageplot-icons/music-stand.svg';
import riser from '../assets/stageplot-icons/riser.svg';

const ICON_BY_KIND: Record<string, string> = {
  amp,
  'guitar-amp': guitarAmp,
  'bass-amp': bassAmp,
  'keyboard-amp': keyboardAmp,
  bass,
  custom,
  drums,
  'drum-kick': drumKick,
  'drum-snare': drumSnare,
  'drum-hihat': drumHihat,
  'drum-rack-tom': drumRackTom,
  'drum-floor-tom': drumFloorTom,
  'drum-crash': drumCrash,
  'drum-ride': drumRide,
  'drum-overhead': drumOverhead,
  guitar,
  keys,
  monitor,
  vocals,
  iem,
  pa,
  subs,
  violin,
  trumpet,
  saxophone,
  power,
  di,
  laptop,
  'music-stand': musicStand,
  riser,
};

export function stageplotIconForKind(kind: string) {
  return ICON_BY_KIND[kind] ?? custom;
}

// Relative on-stage size for each item kind, so e.g. a kick drum reads as
// physically larger than a hi-hat or overhead mic, matching real proportions.
const ICON_SCALE_BY_KIND: Record<string, number> = {
  drums: 1.3,
  'drum-kick': 1.3,
  'drum-floor-tom': 1.15,
  'drum-rack-tom': 1.05,
  'drum-snare': 1,
  'drum-crash': 0.9,
  'drum-ride': 0.9,
  'drum-hihat': 0.85,
  'drum-overhead': 0.8,
  pa: 1.2,
  subs: 1.2,
  amp: 1.1,
  'guitar-amp': 1.1,
  'bass-amp': 1.1,
  'keyboard-amp': 1.1,
  monitor: 0.95,
  iem: 0.75,
  power: 0.65,
  di: 0.65,
  'music-stand': 0.75,
};

export function stageplotIconScaleForKind(kind: string) {
  return ICON_SCALE_BY_KIND[kind] ?? 1;
}

export const STAGEPLOT_ITEM_SCALE_MIN = 0.5;
export const STAGEPLOT_ITEM_SCALE_MAX = 2.5;

// Combines the kind's base proportional scale with the user's own resize-handle
// adjustment (defaults to 1x when the item has never been resized).
export function stageplotItemDisplayScale(item: StageplotItem): number {
  const userScale = typeof item.scale === 'number' && Number.isFinite(item.scale) ? item.scale : 1;
  return stageplotIconScaleForKind(item.kind) * userScale;
}

// Most stage items feed a channel on the input list (mics, DI'd instruments,
// amps). A few instead receive signal from the desk — monitors, PA, subs,
// IEM packs — and belong on a separate output list rather than being mixed
// in with numbered input channels.
const OUTPUT_KINDS = new Set(['monitor', 'pa', 'subs', 'iem']);

export function stageplotIsOutputKind(kind: string): boolean {
  return OUTPUT_KINDS.has(kind);
}

// A channel is a single number ("8") or an inclusive range for stereo pairs and
// multi-channel sources ("1-2", "7–8"). Returns every channel number it covers,
// or [] for anything else (free-text labels, blanks, reversed or huge ranges).
export function stageplotChannelNumbers(channel: string | undefined): number[] {
  const match = channel?.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
  if (!match) return [];
  const start = Number(match[1]);
  const end = match[2] === undefined ? start : Number(match[2]);
  if (end < start || end - start > 128) return [];
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

export function stageplotChannelsOverlap(a: string | undefined, b: string | undefined): boolean {
  const aNums = stageplotChannelNumbers(a);
  const bNums = stageplotChannelNumbers(b);
  if (aNums.length > 0 && bNums.length > 0) {
    const bSet = new Set(bNums);
    return aNums.some((n) => bSet.has(n));
  }
  // Free-text labels (or a range we can't expand) only clash with an identical label.
  const norm = (value: string | undefined) => (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return norm(a) !== '' && norm(a) === norm(b);
}

// The on-stage/legend badge shows the mixer channel when one is assigned,
// since that's what a stage plot's numbers conventionally mean — falling
// back to list position (visually distinct) only for unassigned items, so
// the two kinds of number are never mistakable for each other.
export function stageplotItemBadge(
  item: StageplotItem,
  index: number
): { value: string; isChannel: boolean } {
  const channel = item.channel?.trim();
  return channel ? { value: channel, isChannel: true } : { value: `#${index + 1}`, isChannel: false };
}

// The badge sits on a top corner, because the item's name is written below it. Items close
// together (e.g. a bassist standing right at their amp) get it on the side away from the other.
const BADGE_COLLISION_DISTANCE = 0.1;

export function stageplotItemBadgeSide(item: StageplotItem, items: StageplotItem[]): 'left' | 'right' {
  let nearest: StageplotItem | null = null;
  let nearestDistance = BADGE_COLLISION_DISTANCE;
  for (const other of items) {
    if (other.id === item.id || other.kind === 'riser') continue;
    const distance = Math.hypot(other.x - item.x, other.y - item.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = other;
    }
  }
  return nearest && nearest.x > item.x ? 'left' : 'right';
}

/** A riser is a platform drawn to lie under the others, this wide (of the stage) at scale 1. */
export const STAGEPLOT_RISER_WIDTH = 0.18;
export const STAGEPLOT_RISER_ASPECT = 2;

// Things on stage that nothing is plugged into the desk from. They start without a channel.
const NO_CHANNEL_KINDS = new Set(['power', 'di', 'riser', 'music-stand']);

export function stageplotStartsWithoutChannel(kind: string): boolean {
  return NO_CHANNEL_KINDS.has(kind);
}

/**
 * What is written under an item on the stage. The pieces of a drum kit stand too close for names:
 * their numbers lead to the input list, and the kick carries the drummer's name for the whole kit.
 */
export function stageplotItemCaption(item: StageplotItem): { name: string; player: string } {
  const player = item.player?.trim() ?? '';
  if (!item.kind.startsWith('drum-')) return { name: item.label.trim(), player };
  return { name: item.kind === 'drum-kick' ? player : '', player: '' };
}

export interface StageplotListEntry {
  item: StageplotItem;
  /** The item's place among all items, for its badge when it has no channel. */
  index: number;
}

/** A plot's items as the lists an engineer reads: inputs, monitor mixes, and what needs no channel. */
export function stageplotLists(items: StageplotItem[]): { inputs: StageplotListEntry[]; monitors: StageplotListEntry[]; others: StageplotListEntry[] } {
  const entries = items.map((item, index) => ({ item, index }));
  const numbered = entries.filter(({ item }) => !item.noChannel).sort(compareStageplotItemsByChannel);
  return {
    inputs: numbered.filter(({ item }) => !stageplotIsOutputKind(item.kind)),
    monitors: numbered.filter(({ item }) => stageplotIsOutputKind(item.kind)),
    others: entries.filter(({ item }) => item.noChannel),
  };
}

/** The other item on the same list that already uses this item's channel, if any. */
export function stageplotChannelClash(item: StageplotItem, items: StageplotItem[]): StageplotItem | undefined {
  if (item.noChannel || !item.channel?.trim()) return undefined;
  return items.find((other) => other.id !== item.id && !other.noChannel
    && stageplotIsOutputKind(other.kind) === stageplotIsOutputKind(item.kind)
    && stageplotChannelsOverlap(other.channel, item.channel));
}

// Orders legend rows the way a sound engineer reads an input list: numbered
// channels ascending first, then anything without a (valid numeric) channel
// yet, then items marked as not needing a channel at all — each group in the
// order it was added to the stage.
export function compareStageplotItemsByChannel(
  a: { item: StageplotItem; index: number },
  b: { item: StageplotItem; index: number }
): number {
  const aNoChannel = a.item.noChannel === true;
  const bNoChannel = b.item.noChannel === true;
  if (aNoChannel !== bNoChannel) return aNoChannel ? 1 : -1;
  if (aNoChannel && bNoChannel) return a.index - b.index;

  const aChannel = a.item.channel?.trim();
  const bChannel = b.item.channel?.trim();
  const aNum = stageplotChannelNumbers(aChannel)[0] ?? NaN;
  const bNum = stageplotChannelNumbers(bChannel)[0] ?? NaN;
  const aHasNum = !Number.isNaN(aNum);
  const bHasNum = !Number.isNaN(bNum);

  if (aHasNum && bHasNum) return aNum - bNum;
  if (aHasNum) return -1;
  if (bHasNum) return 1;
  return a.index - b.index;
}

