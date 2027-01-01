/**
 * Puts one person's edit on top of what a bandmate has saved since. `before` is what was on that
 * person's screen, `after` what they made of it, and `current` what the server has now.
 */

/** For lists of ids or links: what was added and removed is added and removed, the rest stays. */
export function mergeList(before: string[], after: string[], current: string[]): string[] {
  const added = after.filter((entry) => !before.includes(entry) && !current.includes(entry));
  const removed = new Set(before.filter((entry) => !after.includes(entry)));
  const kept = current.filter((entry) => !removed.has(entry));
  const inOrderOf = (order: string[], entries: string[]) => order.filter((entry) => entries.includes(entry));
  const moved = inOrderOf(before, after).join('\n') !== inOrderOf(after, before).join('\n');
  if (!moved) return [...kept, ...added];
  // Put in a new order: that order wins, with what only the bandmate added last.
  return [
    ...after.filter((entry) => kept.includes(entry) || added.includes(entry)),
    ...kept.filter((entry) => !after.includes(entry)),
  ];
}

/** For things with an id, such as those on a stage plot: only the fields that were changed are changed. */
export function mergeItems<T extends { id: string }>(before: T[], after: T[], current: T[]): T[] {
  const ids = (items: T[]) => items.map((item) => item.id);
  const find = (items: T[], id: string) => items.find((item) => item.id === id);
  return mergeList(ids(before), ids(after), ids(current)).flatMap((id) => {
    const was = find(before, id);
    const mine = find(after, id);
    const theirs = find(current, id);
    if (!was || !mine || !theirs) return theirs ?? mine ?? [];
    const fields = [...new Set([...Object.keys(was), ...Object.keys(mine)])] as (keyof T)[];
    const changed = fields.filter((field) => JSON.stringify(was[field]) !== JSON.stringify(mine[field]));
    return { ...theirs, ...Object.fromEntries(changed.map((field) => [field, mine[field]])) };
  });
}
