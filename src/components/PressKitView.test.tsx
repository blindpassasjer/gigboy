import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PressKitView from './PressKitView';
import type { PressKit } from '../types';

const mocks = vi.hoisted(() => ({
  updateBandPressKit: vi.fn(async () => null),
  onUpdate: null as null | ((props: { editor: { getHTML: () => string } }) => void),
}));

vi.mock('../context/BandsContext', () => ({
  useBands: () => ({
    bandToursByBandId: { b1: [] }, updateBandPressKit: mocks.updateBandPressKit,
    deleteBandPressKit: vi.fn(), refreshBandPressKits: vi.fn(), refreshBandTrash: vi.fn(), updateBandLogo: vi.fn(), refreshBandTours: vi.fn(),
  }),
}));
vi.mock('../lib/dataClient', () => ({
  dataClient: {
    bandPressKitImages: { list: async () => [] },
    bandPressKitShares: { get: async () => null },
    bandGigs: { list: async () => [] },
  },
}));
vi.mock('./OfflineButton', () => ({ default: () => null }));
// The rich text editor needs a real browser; what matters here is what happens to its text.
vi.mock('@tiptap/react', () => ({
  useEditor: (options: { onUpdate: typeof mocks.onUpdate }) => { mocks.onUpdate = options.onUpdate; return null; },
  useEditorState: () => ({}),
  EditorContent: () => null,
}));

const kit = (changes: Partial<PressKit> = {}) => ({ id: 'k1', name: 'Kit', richText: '<p>old</p>', imageIds: [], videoUrls: [], ...changes }) as PressKit;
const view = (shown: PressKit) => (
  <PressKitView bandId="b1" bandName="Band" kit={shown} canEdit userId="u1" userEmail="u@x" onDelete={vi.fn()} />
);
const type = (html: string) => act(() => mocks.onUpdate?.({ editor: { getHTML: () => html } }));

describe('PressKitView saving', () => {
  beforeEach(() => { mocks.updateBandPressKit.mockClear(); });
  afterEach(cleanup);

  it('saves the text on its way out when the page is left', async () => {
    const { unmount } = render(view(kit()));
    await act(async () => {});
    type('<p>new</p>');
    unmount();
    expect(mocks.updateBandPressKit.mock.calls).toEqual([['b1', 'k1', { richText: '<p>new</p>' }]]);
  });

  it('saves the text to the kit it was typed in when another is opened', async () => {
    const { rerender } = render(view(kit()));
    await act(async () => {});
    type('<p>new</p>');
    rerender(view(kit({ id: 'k2' })));
    expect(mocks.updateBandPressKit.mock.calls).toEqual([['b1', 'k1', { richText: '<p>new</p>' }]]);
  });

  it('sends only the videos when a video is added', async () => {
    render(view(kit()));
    await act(async () => {});
    const field = screen.getByPlaceholderText(/^YouTube, Vimeo/);
    fireEvent.change(field, { target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(mocks.updateBandPressKit).toHaveBeenCalled());
    expect(mocks.updateBandPressKit.mock.calls).toEqual([['b1', 'k1', {
      videoUrls: ['https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
      selectedVideoUrls: ['https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    }]]);
  });

  it('keeps a release name being typed when another part is saved', async () => {
    const { rerender } = render(view(kit({ presaveUrls: ['https://x.lnk.to/a'] })));
    await act(async () => {});
    const field = screen.getByPlaceholderText(/^Release name/);
    fireEvent.change(field, { target: { value: 'New alb' } });
    rerender(view(kit({ presaveUrls: ['https://x.lnk.to/a'], videoUrls: [] })));
    expect(field).toHaveValue('New alb');
  });
});
