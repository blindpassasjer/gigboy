import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PressKitContactCard from './PressKitContactCard';
import type { PressKit } from '../types';

const mocks = vi.hoisted(() => ({
  update: vi.fn<(band: string, kit: string, changes: object) => Promise<string | null>>(async () => null),
  error: vi.fn(),
}));
vi.mock('../context/BandsContext', () => ({ useBands: () => ({ updateBandPressKit: mocks.update }) }));
vi.mock('../utils/anchoredToast', () => ({ default: { error: mocks.error } }));

const kit = (changes: Partial<PressKit> = {}) => ({ id: 'k1', name: 'Kit', links: [], ...changes }) as unknown as PressKit;
const card = (shown: PressKit, canEdit = true) => <PressKitContactCard bandId="b1" kit={shown} canEdit={canEdit} />;

describe('PressKitContactCard', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('saves only the field that was typed in, also when the page is left', () => {
    const { unmount } = render(card(kit({ contactName: 'Kari' })));
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '555 01' } });
    unmount();
    expect(mocks.update.mock.calls).toEqual([['b1', 'k1', { contactPhone: '555 01' }]]);
  });

  it('keeps what is typed while an earlier save is on its way, and after a failed one', async () => {
    let finish: (error: string | null) => void = () => {};
    mocks.update.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    render(card(kit()));
    const field = screen.getByLabelText('Name');
    fireEvent.change(field, { target: { value: 'Ka' } });
    fireEvent.blur(field);
    fireEvent.change(field, { target: { value: 'Kari' } });
    await act(async () => finish(null));
    expect(field).toHaveValue('Kari');

    mocks.update.mockResolvedValueOnce('No connection');
    fireEvent.blur(field);
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('No connection'));
    expect(field).toHaveValue('Kari');
  });

  it('adds and removes links, and refuses what is not one', async () => {
    render(card(kit({ links: ['https://instagram.com/band'] })));
    const field = screen.getByLabelText('Add link');
    fireEvent.change(field, { target: { value: 'hello' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(mocks.error).toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: 'band.example' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(field).toHaveValue(''));
    expect(mocks.update).toHaveBeenLastCalledWith('b1', 'k1', { links: ['https://instagram.com/band', 'https://band.example/'] }, expect.objectContaining({ id: 'k1' }));

    await act(async () => { fireEvent.click(screen.getByLabelText('Remove Instagram')); });
    expect(mocks.update).toHaveBeenLastCalledWith('b1', 'k1', { links: [] }, expect.objectContaining({ id: 'k1' }));
  });

  it('shows readers what is filled in, with nothing to change', () => {
    const { rerender, container } = render(card(kit({ contactEmail: 'kari@example.com' }), false));
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly');
    expect(screen.queryByLabelText('Phone')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Add link')).not.toBeInTheDocument();
    rerender(card(kit(), false));
    expect(container).toBeEmptyDOMElement();
  });
});
