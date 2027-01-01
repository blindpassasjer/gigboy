import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PressKitView from './PressKitView';
import type { PressKit } from '../types';

const mocks = vi.hoisted(() => ({
  updateBandPressKit: vi.fn(async () => null),
  saveBandPressKitText: vi.fn(async (_band: string, _kit: string, text: string) => text),
  upload: vi.fn(async (_band: string, file: File) => ({ id: file.name, title: file.name, url: `/${file.name}`, mimeType: 'image/png', createdAt: 'z' })),
  toastError: vi.fn(),
  zip: vi.fn<(payload: unknown) => Promise<Blob>>(async () => new Blob()),
  onUpdate: null as null | ((props: { editor: { getHTML: () => string } }) => void),
}));

vi.mock('../context/BandsContext', () => ({
  useBands: () => ({
    bandToursByBandId: { b1: [] }, updateBandPressKit: mocks.updateBandPressKit, saveBandPressKitText: mocks.saveBandPressKitText,
    deleteBandPressKit: vi.fn(), refreshBandPressKits: vi.fn(), refreshBandTrash: vi.fn(), updateBandLogo: vi.fn(), refreshBandTours: vi.fn(),
  }),
}));
vi.mock('../lib/dataClient', () => ({
  dataClient: {
    bandPressKitImages: { upload: mocks.upload, list: async () => ['a', 'b', 'c'].map((id) => ({ id, title: id, url: `/${id}`, mimeType: 'image/png', createdAt: id })) },
    bandPressKitShares: { get: async () => null },
    bandGigs: { list: async () => [] },
  },
}));
vi.mock('../lib/pressKitZip', () => ({ generatePressKitZip: mocks.zip }));
vi.mock('../utils/imageThumbnail', () => ({ createWebpThumbnail: async () => new Blob(), toUploadableImage: async (file: File) => file }));
vi.mock('../utils/anchoredToast', () => ({ default: { success: vi.fn(), error: mocks.toastError } }));
vi.mock('./OfflineButton', () => ({ default: () => null }));
// The rich text editor needs a real browser; what matters here is what happens to its text.
vi.mock('@tiptap/react', () => ({
  useEditor: (options: { onUpdate: typeof mocks.onUpdate }) => { mocks.onUpdate = options.onUpdate; return null; },
  useEditorState: () => ({}),
  EditorContent: () => null,
}));

const kit = (changes: Partial<PressKit> = {}) => ({ id: 'k1', name: 'Kit', richText: '<p>old</p>', imageIds: [], videoUrls: [], ...changes }) as PressKit;
const view = (shown: PressKit, canEdit = true) => (
  <PressKitView bandId="b1" bandName="Band" kit={shown} canEdit={canEdit} userId="u1" userEmail="u@x" onDelete={vi.fn()} />
);
const type = (html: string) => act(() => mocks.onUpdate?.({ editor: { getHTML: () => html } }));

describe('PressKitView saving', () => {
  beforeEach(() => { mocks.updateBandPressKit.mockClear(); mocks.saveBandPressKitText.mockClear(); });
  afterEach(cleanup);

  it('saves the text on its way out when the page is left', async () => {
    const { unmount } = render(view(kit()));
    await act(async () => {});
    type('<p>new</p>');
    unmount();
    expect(mocks.saveBandPressKitText.mock.calls).toEqual([['b1', 'k1', '<p>new</p>', '<p>old</p>']]);
  });

  it('saves the text to the kit it was typed in when another is opened', async () => {
    const { rerender } = render(view(kit()));
    await act(async () => {});
    type('<p>new</p>');
    rerender(view(kit({ id: 'k2' })));
    expect(mocks.saveBandPressKitText.mock.calls).toEqual([['b1', 'k1', '<p>new</p>', '<p>old</p>']]);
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
    }, expect.objectContaining({ id: 'k1' })]]);
  });

  it('keeps a release name being typed when another part is saved', async () => {
    const { rerender } = render(view(kit({ presaveUrls: ['https://x.lnk.to/a'] })));
    await act(async () => {});
    const field = screen.getByPlaceholderText(/^Release name/);
    fireEvent.change(field, { target: { value: 'New alb' } });
    rerender(view(kit({ presaveUrls: ['https://x.lnk.to/a'], videoUrls: [] })));
    expect(field).toHaveValue('New alb');
  });

  it('keeps a release date picked while the name is being saved', async () => {
    const { container, rerender } = render(view(kit()));
    await act(async () => {});
    const date = container.querySelector('input[type="date"]')!;
    fireEvent.change(date, { target: { value: '2027-02-01' } });
    rerender(view(kit({ presaveReleaseName: 'EP' })));
    expect(date).toHaveValue('2027-02-01');
    fireEvent.blur(date);
    expect(mocks.updateBandPressKit.mock.calls).toEqual([['b1', 'k1', { presaveReleaseDate: '2027-02-01' }, expect.objectContaining({ id: 'k1' })]]);
  });

  it('adds the remaining images after the ones already put in order', async () => {
    render(view(kit({ imageIds: ['b', 'a'] })));
    fireEvent.click(await screen.findByLabelText('Select all'));
    expect(mocks.updateBandPressKit.mock.calls).toEqual([['b1', 'k1', { imageIds: ['b', 'a', 'c'] }, expect.objectContaining({ id: 'k1' })]]);
  });

  it('adds the other pictures when one of them cannot be uploaded', async () => {
    mocks.upload.mockImplementationOnce(async () => { throw new Error('File is too large.'); });
    const { container } = render(view(kit({ imageIds: ['a'] })));
    await act(async () => {});
    const files = ['huge.png', 'fine.png'].map((name) => new File(['x'], name, { type: 'image/png' }));
    fireEvent.change(container.querySelector('#pk-img-input')!, { target: { files } });
    await waitFor(() => expect(mocks.updateBandPressKit).toHaveBeenCalled());
    expect(mocks.updateBandPressKit.mock.calls).toEqual([['b1', 'k1', { imageIds: ['a', 'fine.png'] }, expect.objectContaining({ id: 'k1' })]]);
    expect(mocks.toastError.mock.calls[0][0]).toBe('huge.png: File is too large.');
  });

  it('leaves unticked links out of the ZIP', async () => {
    render(view(kit({
      videoUrls: ['https://youtu.be/shown11', 'https://youtu.be/draft11'], selectedVideoUrls: ['https://youtu.be/shown11'],
      presaveUrls: ['https://a.lnk.to/shown', 'https://a.lnk.to/draft'], selectedPresaveUrls: ['https://a.lnk.to/shown'],
    })));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByText('Download ZIP'));
    await waitFor(() => expect(mocks.zip).toHaveBeenCalled());
    expect(mocks.zip.mock.calls[0][0]).toMatchObject({ videoUrls: ['https://youtu.be/shown11'], presaveUrls: ['https://a.lnk.to/shown'] });
  });

  it('offers Share only to those who can edit', async () => {
    const { rerender } = render(view(kit()));
    await act(async () => {});
    expect(screen.queryByText('Share')).toBeInTheDocument();
    rerender(view(kit(), false));
    expect(screen.queryByText('Share')).not.toBeInTheDocument();
  });
});
