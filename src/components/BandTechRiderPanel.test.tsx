import { MemoryRouter } from 'react-router-dom';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InputList } from '../types';
import BandTechRiderPanel from './BandTechRiderPanel';

const { share, list, copyText } = vi.hoisted(() => ({
  share: vi.fn(async () => null),
  list: vi.fn(async () => [{ id: 'r1', publicShareId: 'new-link' }]),
  copyText: vi.fn(async () => true),
}));
vi.mock('../lib/dataClient', () => ({ dataClient: { bandRiders: { list } } }));
vi.mock('../utils/copyText', () => ({ copyText }));

vi.mock('../context/BandsContext', () => ({
  useBands: () => ({
    renameBandInputList: vi.fn(async () => null),
    updateBandInputListIcon: vi.fn(),
    setBandInputListPublicShare: share,
    updateBandInputListContent: vi.fn(),
    updateBandInputListStageplotContent: vi.fn(),
    deleteBandInputList: vi.fn(),
  }),
}));

vi.mock('./StageplotEditor', () => ({
  default: ({ stageplot }: { stageplot: { id: string } }) => <div data-testid="stageplot">{stageplot.id}</div>,
}));

vi.mock('./InputListEditor', () => ({
  default: ({ rider }: { rider: { id: string } }) => <div data-testid="input-list">{rider.id}</div>,
}));

function rider(id: string, name: string): InputList {
  return { id, name, items: [], createdAt: 0, updatedAt: 0 } as unknown as InputList;
}

describe('BandTechRiderPanel', () => {
  afterEach(cleanup);

  it('switches to the rider in the URL when another rider was already open', () => {
    const riders = [rider('r1', 'Rider one'), rider('r2', 'Rider two')];
    const { rerender } = render(
      <BandTechRiderPanel bandId="b1" bandName="Band" riders={riders} canEdit initialRiderId="r1" />,
      { wrapper: MemoryRouter },
    );
    expect(screen.getByTestId('input-list').textContent).toBe('r1');
    expect(screen.getByTestId('stageplot').textContent).toBe('r1');

    rerender(<BandTechRiderPanel bandId="b1" bandName="Band" riders={riders} canEdit initialRiderId="r2" />);
    expect(screen.getByTestId('input-list').textContent).toBe('r2');
    expect(screen.getByTestId('stageplot').textContent).toBe('r2');
  });

  it('lets go of the name of a new rider once it is named', async () => {
    const panel = (name: string) => (
      <BandTechRiderPanel bandId="b1" bandName="Band" riders={[rider('r1', name)]} canEdit initialRiderId="r1" autoStartRenameToken={1} />
    );
    const { rerender } = render(panel('New rider'), { wrapper: MemoryRouter });
    const field = screen.getByDisplayValue('New rider');
    fireEvent.change(field, { target: { value: 'Main' } });
    rerender(panel('New rider')); // saved or changed by a bandmate: a new object
    expect(field).toHaveValue('Main');
    fireEvent.keyDown(field, { key: 'Enter' });
    rerender(panel('Main'));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Main'));
  });

  it('offers sharing only to those who can edit', () => {
    const panel = (canEdit: boolean) => <BandTechRiderPanel bandId="b1" bandName="Band" riders={[rider('r1', 'One')]} canEdit={canEdit} initialRiderId="r1" />;
    const { rerender } = render(panel(true), { wrapper: MemoryRouter });
    expect(screen.queryByText('Share')).toBeInTheDocument();
    rerender(panel(false));
    expect(screen.queryByText('Share')).not.toBeInTheDocument();
  });

  it('copies the link the server made, and the same one after that', async () => {
    const panel = (shared: Partial<InputList>) => <BandTechRiderPanel bandId="b1" bandName="Band" riders={[{ ...rider('r1', 'One'), ...shared }]} canEdit initialRiderId="r1" />;
    const { rerender } = render(panel({}), { wrapper: MemoryRouter });
    fireEvent.click(screen.getByText('Share'));
    await waitFor(() => expect(copyText).toHaveBeenLastCalledWith(expect.stringMatching(/\/public\/bands\/b1\/band\/riders\/new-link$/)));
    expect(share).toHaveBeenCalledWith('b1', 'r1', true);

    rerender(panel({ publicShareEnabled: true, publicShareId: 'shown' }));
    fireEvent.click(screen.getByText('Copy link'));
    await waitFor(() => expect(copyText).toHaveBeenLastCalledWith(expect.stringMatching(/\/riders\/shown$/)));
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('falls back to the first rider when the URL rider does not exist', () => {
    const riders = [rider('r1', 'Rider one'), rider('r2', 'Rider two')];
    render(<BandTechRiderPanel bandId="b1" bandName="Band" riders={riders} canEdit initialRiderId="missing" />, { wrapper: MemoryRouter });
    expect(screen.getByTestId('input-list').textContent).toBe('r1');
  });
});
