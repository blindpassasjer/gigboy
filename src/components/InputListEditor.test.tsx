import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InputListEditor from './InputListEditor';
import type { InputList, RiderContent } from '../types';

const rider = (id: string, hospitalityNotes: string) => ({ id, name: id, hospitalityNotes }) as InputList;
const hospitality = () => screen.getByRole('textbox', { name: 'Hospitality' });

describe('InputListEditor autosave', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  function editor(shown: InputList, onSaveContent: (content: RiderContent) => void) {
    return (
      <InputListEditor rider={shown} canEdit onRename={vi.fn()} onSaveContent={onSaveContent} onCopyPublicLink={vi.fn()} />
    );
  }

  it('saves what was just typed when the page is left', () => {
    const save = vi.fn();
    const { unmount } = render(editor(rider('one', 'water'), save));
    fireEvent.change(hospitality(), { target: { value: 'beer' } });
    unmount();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toMatchObject({ hospitalityNotes: 'beer' });
  });

  it('saves it to the rider it was typed in when another is opened', () => {
    const saveOne = vi.fn();
    const saveTwo = vi.fn();
    const { rerender } = render(editor(rider('one', 'water'), saveOne));
    fireEvent.change(hospitality(), { target: { value: 'beer' } });
    rerender(editor(rider('two', 'tea'), saveTwo));
    vi.runAllTimers();
    expect(saveOne).toHaveBeenCalledTimes(1);
    expect(saveOne.mock.calls[0][0]).toMatchObject({ hospitalityNotes: 'beer' });
    expect(saveTwo).not.toHaveBeenCalled();
    expect(hospitality()).toHaveValue('tea');
  });

  it('saves nothing when the change was undone straight away', () => {
    const save = vi.fn();
    render(editor(rider('one', 'water'), save));
    fireEvent.change(hospitality(), { target: { value: 'beer' } });
    fireEvent.change(hospitality(), { target: { value: 'water' } });
    vi.runAllTimers();
    expect(save).not.toHaveBeenCalled();
  });
});
