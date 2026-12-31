import { useState } from 'react';

export const SONGS = ['Amazing Grace', 'Scarborough Fair', 'House of the Rising Sun', 'Wild Rover'];
export type Layout = 'pages' | 'scroll' | 'autoscroll';
export type Content = 'both' | 'lyrics' | 'chords';
export type Sync = 'solo' | 'follow' | 'lead';

/** One phone's settings: everything the menu can change in the app today. */
export function useMenuState() {
  const [song, setSong] = useState(0);
  const [layout, setLayout] = useState<Layout>('autoscroll');
  const [content, setContent] = useState<Content>('both');
  const [text, setText] = useState(100);
  const [chord, setChord] = useState(100);
  const [seconds, setSeconds] = useState(180);
  const [flash, setFlash] = useState(true);
  const [click, setClick] = useState(false);
  const [sync, setSync] = useState<Sync>('solo');
  const [scrolling, setScrolling] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [columns, setColumns] = useState(true);
  const [counting, setCounting] = useState(0);
  const [open, setOpen] = useState(true);
  const [note, setNote] = useState('');
  /** Closes the menu, as the app does after an action, and says what would happen. */
  const act = (message: string) => { setNote(message); setOpen(false); };
  return {
    song, setSong, layout, setLayout, content, setContent, text, setText, chord, setChord, seconds, setSeconds,
    flash, setFlash, click, setClick, sync, setSync, scrolling, setScrolling, countIn, setCountIn, columns, setColumns, counting, setCounting, open, setOpen, note, setNote, act,
  };
}
export type MenuState = ReturnType<typeof useMenuState>;
export const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export const SYNC_TEXT: Record<Sync, string> = {
  solo: 'You move through the setlist on your own.',
  follow: 'Your screen follows the leader’s.',
  lead: 'Everyone who follows sees what you see.',
};
export const CONTENT_NAME: Record<Content, string> = { both: 'Showing both', lyrics: 'Lyrics only', chords: 'Chords only' };
