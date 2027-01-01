import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { InputList } from '../types';
import RiderSheet from './RiderSheet';

afterEach(cleanup);

const at = { x: 0.5, y: 0.5, rotation: 0 };
const headers = (table: HTMLElement) => within(table).getAllByRole('columnheader').map((cell) => cell.textContent);

describe('RiderSheet', () => {
  it('shows a rider made before the new fields, with its free text and without empty columns', () => {
    const old = {
      id: 'r', name: 'Old rider',
      items: [
        { ...at, id: 'v', kind: 'vocals', label: 'Lead Vox', channel: '1', description: 'Own SM58, needs 48V', stand: 'Tall boom' },
        { ...at, id: 'k', kind: 'keys', label: 'Keys', channel: '2-3' },
        { ...at, id: 'm', kind: 'monitor', label: 'Wedge', channel: '1', description: 'Mostly vocals' },
        { ...at, id: 'c', kind: 'custom', label: 'Carpet', noChannel: true, description: '2 x 2 m' },
      ],
      hospitalityNotes: 'Water', logisticsNotes: '',
    } as unknown as InputList;
    render(<RiderSheet rider={old} bandName="The Band" />);

    const [inputs, monitors] = screen.getAllByRole('table');
    expect(headers(inputs)).toEqual(['Ch', 'Source', 'Stand', 'Notes']);
    expect(within(inputs).getByText('Own SM58, needs 48V')).toBeTruthy();
    expect(headers(monitors)).toEqual(['Mix', 'Type', 'Wants to hear']);
    expect(screen.getByText('Carpet (2 x 2 m)')).toBeTruthy();
    expect(screen.getByText('Inputs: 3 · Monitor mixes: 1')).toBeTruthy();
    expect(screen.getByText('Water')).toBeTruthy();
    expect(screen.queryByText('Logistics')).toBeNull();
  });

  it('shows the contact, who brings what, and counts equal items', () => {
    const power = { ...at, kind: 'power', label: 'Power', noChannel: true, broughtBy: 'venue' as const };
    render(<RiderSheet rider={{
      id: 'r', name: 'Club', contactName: 'Kari', contactPhone: '+47 555 01', contactEmail: 'kari@example.com',
      items: [
        { ...at, id: 'v', kind: 'vocals', label: 'Vox', channel: '1', player: 'Kari', mic: 'Condenser', phantom: true, broughtBy: 'band' },
        { ...power, id: 'p1' }, { ...power, id: 'p2' },
      ],
    } as InputList} />);
    expect(headers(screen.getByRole('table'))).toEqual(['Ch', 'Source', 'Player', 'Mic / DI', '48 V', 'Brings']);
    expect(screen.getByText('Power (Venue) × 2')).toBeTruthy();
    expect(screen.getByRole('link', { name: '+47 555 01' }).getAttribute('href')).toBe('tel:+4755501');
    expect(screen.getByRole('link', { name: 'kari@example.com' }).getAttribute('href')).toBe('mailto:kari@example.com');
  });
});
