// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Composer } from './composer';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Composer />
    </QueryClientProvider>,
  );

const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));

describe('composer', () => {
  it('asks for text or a photo at the field', async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);
    show();
    publish();
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Напишите что-нибудь или добавьте фото');
    });
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('refuses a file over 10 MB without sending it, and a fifth photo', async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);
    show();
    const input = screen.getByTestId('photo-input');
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.jpg');
    fireEvent.change(input, { target: { files: [big] } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Файл больше 10 МБ');
    });
    const five = Array.from({ length: 5 }, (_, i) => new File(['x'], `${i}.jpg`));
    fireEvent.change(input, { target: { files: five } });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Не больше 4 фото');
    });
    expect(fetchStub).not.toHaveBeenCalled();
  });
});
