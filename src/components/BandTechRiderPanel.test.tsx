import { MemoryRouter } from 'react-router-dom';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InputList } from '../types';
import BandTechRiderPanel from './BandTechRiderPanel';

vi.mock('../context/BandsContext', () => ({
  useBands: () => ({
    renameBandInputList: vi.fn(),
    updateBandInputListIcon: vi.fn(),
    setBandInputListPublicShare: vi.fn(),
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

  it('falls back to the first rider when the URL rider does not exist', () => {
    const riders = [rider('r1', 'Rider one'), rider('r2', 'Rider two')];
    render(<BandTechRiderPanel bandId="b1" bandName="Band" riders={riders} canEdit initialRiderId="missing" />, { wrapper: MemoryRouter });
    expect(screen.getByTestId('input-list').textContent).toBe('r1');
  });
});
