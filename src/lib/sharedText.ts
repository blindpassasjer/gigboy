import { mergeRichText } from '../../server/lib/mergeRichText';

interface Options {
  /** What the server has now. */
  base: string;
  /** Sends the text, and the version it was written on top of. Returns what the server stored, or null. */
  save: (text: string, base: string) => Promise<string | null>;
  /** Shows text that now also has a bandmate's changes. */
  show: (text: string) => void;
}

/**
 * A text several bandmates may have open. Each save says which version it was written on, so the
 * server can put both people's changes together, and what comes back is shown without losing what
 * was typed in the meantime.
 */
export function createSharedText({ base: loaded, save, show }: Options) {
  let base = loaded;
  let mine = loaded;
  let saving = false;
  let again = false;

  const take = (next: string) => {
    if (next === mine) return;
    mine = next;
    show(next);
  };

  async function saveNow(): Promise<void> {
    if (saving) { again = true; return; }
    saving = true;
    const sent = mine;
    const stored = await save(sent, base);
    saving = false;
    if (stored !== null) {
      base = stored;
      take(mergeRichText(sent, mine, stored));
    }
    if (again) {
      again = false;
      if (mine !== base) await saveNow();
    }
  }

  return {
    typed(text: string) { mine = text; },
    save: saveNow,
    /** The kit was loaded again. While saving, the answer to that save is newer. */
    received(text: string) {
      if (saving || text === base) return;
      const merged = mergeRichText(base, mine, text);
      base = text;
      take(merged);
    },
  };
}
