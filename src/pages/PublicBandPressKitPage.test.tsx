import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PublicBandPressKitPage from './PublicBandPressKitPage';

const get = vi.hoisted(() => vi.fn());
vi.mock('../lib/dataClient', () => ({ dataClient: { publicPressKits: { get } } }));

const photo = (id: string) => ({ id, title: `Photo ${id}`, url: `/${id}`, smallUrl: `/${id}/small`, largeUrl: `/${id}/large`, mimeType: 'image/jpeg' });
const open = async (kit: object, images: object[] = []) => {
  get.mockResolvedValue({ kit: { id: 'k1', name: 'My own name', richText: '', imageIds: [], videoUrls: [], ...kit }, bandName: 'The Band', bandLogo: null, images, tourDates: [] });
  const page = render(
    <MemoryRouter initialEntries={['/kit/t1']}><Routes><Route path="/kit/:token" element={<PublicBandPressKitPage />} /></Routes></MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1, name: 'The Band' });
  return page;
};

describe('the press kit page people are sent', () => {
  afterEach(cleanup);

  it('shows how to reach the band, and only web links', async () => {
    await open({ tagline: 'Two voices', contactName: ' Kari ', contactEmail: 'kari@example.com ', contactPhone: '+47 555 01', links: ['https://instagram.com/band', 'https://www.band.example/', 'javascript:alert(1)'] });
    expect(screen.getByText('Two voices')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '#contact');
    expect(screen.getByRole('link', { name: 'kari@example.com' })).toHaveAttribute('href', 'mailto:kari@example.com');
    expect(screen.getByRole('link', { name: '+47 555 01' })).toHaveAttribute('href', 'tel:+4755501');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Instagram', 'band.example']);
  });

  it('leaves out what is empty', async () => {
    const { container } = await open({});
    expect(screen.queryByRole('link', { name: 'Contact' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(container.querySelector('.presskit-hero img')).toBeNull();
    expect(screen.queryByText('My own name')).not.toBeInTheDocument();
  });

  it('says so when there is nothing in the kit but an emptied text', async () => {
    await open({ richText: '<p></p>' });
    expect(screen.getByText('This press kit has no content yet.')).toBeInTheDocument();
  });

  it('puts the first photo on top in large, and opens photos from small copies', async () => {
    const { container } = await open({}, [photo('a'), photo('b')]);
    expect(container.querySelector('.presskit-hero-image')).toHaveAttribute('src', '/a/large');
    expect(screen.getByAltText('Photo b')).toHaveAttribute('src', '/b/small');

    fireEvent.click(screen.getByRole('button', { name: /^Preview.*Photo a/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByAltText('Photo a')).toHaveAttribute('src', '/a/large');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(within(dialog).getByAltText('Photo b')).toHaveAttribute('src', '/b/large');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
