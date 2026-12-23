import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import toast from '../utils/anchoredToast';
import { cancelToastDialog, showConfirmToast, showPromptToast } from '../utils/toastDialogs';
import ToastDialogHost from './ToastDialog';
import Toasts from './Toasts';

/** In small steps, so React runs the effects that set the next timer in between. */
async function advance(ms: number) {
  for (let left = ms; left >= 0; left -= 100) {
    await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(left, 100)); });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  render(<><Toasts /><ToastDialogHost /></>);
});

afterEach(async () => {
  act(() => { toast.dismiss(); cancelToastDialog(); });
  await advance(2000);
  cleanup();
  vi.useRealTimers();
});

describe('Toasts', () => {
  it('shows one copy of a repeated message, and different messages together', () => {
    act(() => { toast.error('No connection'); toast.error('No connection'); toast.success('Saved'); });
    expect(screen.getAllByText('No connection')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('No connection');
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });

  it('keeps errors longer than successes, and through presses elsewhere', async () => {
    act(() => { toast.error('Failed'); toast.success('Saved'); });
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    await advance(5000);
    expect(screen.queryByText('Saved')).toBeNull();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    await advance(4000);
    expect(screen.queryByText('Failed')).toBeNull();
  });

  it('closes one toast without freezing the others', async () => {
    act(() => { toast.success('One'); toast.success('Two'); });
    const one = screen.getByText('One').closest('.toast') as HTMLElement;
    fireEvent.pointerEnter(one, { pointerType: 'mouse' });
    fireEvent.click(one.querySelector('button')!);
    await advance(300);
    expect(screen.queryByText('One')).toBeNull();
    await advance(5000);
    expect(screen.queryByText('Two')).toBeNull();
  });
});

describe('toast dialogs', () => {
  it('waits for an answer instead of cancelling by itself', async () => {
    let answer: string | null | undefined;
    act(() => { void showPromptToast('Name', { initialValue: 'Old' }).then((value) => { answer = value; }); });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'New' } });
    await advance(120_000);
    expect(answer).toBeUndefined();
    fireEvent.pointerDown(document.body);
    fireEvent.submit(screen.getByRole('dialog'));
    await advance(0);
    expect(answer).toBe('New');
  });

  it('replaces an open question, answering it with cancel', async () => {
    const answers: boolean[] = [];
    act(() => {
      void showConfirmToast('First?').then((value) => answers.push(value));
      void showConfirmToast('Second?').then((value) => answers.push(value));
    });
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    await advance(0);
    expect(answers).toEqual([false]);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await advance(0);
    expect(answers).toEqual([false, true]);
  });

  it('takes Escape for itself, and starts on Cancel', async () => {
    const pageEscape = vi.fn();
    window.addEventListener('keydown', pageEscape);
    let answer: boolean | undefined;
    act(() => { void showConfirmToast('Sure?').then((value) => { answer = value; }); });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await advance(0);
    expect(answer).toBe(false);
    expect(pageEscape).not.toHaveBeenCalled();
    window.removeEventListener('keydown', pageEscape);
  });

  it('a press elsewhere cancels a yes/no question', async () => {
    let answer: boolean | undefined;
    act(() => { void showConfirmToast('Sure?').then((value) => { answer = value; }); });
    fireEvent.pointerDown(document.body);
    await advance(0);
    expect(answer).toBe(false);
  });
});
