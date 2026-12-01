// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProfileForm } from './profile-form';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const me = {
  id: 1,
  email: 'a@example.com',
  username: 'anna',
  name: 'Аня',
  bio: '',
  isPrivate: false,
  avatarPhotoId: null,
};

describe('profile form', () => {
  it('shows errors at the name and the description and sends nothing', async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProfileForm me={me} />
      </QueryClientProvider>,
    );
    fireEvent.input(screen.getByLabelText('Имя'), { target: { value: '  ' } });
    fireEvent.input(screen.getByLabelText('О себе'), { target: { value: 'x'.repeat(301) } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => {
      expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
        'Имя — от 1 до 60 символов',
        'Не больше 300 символов',
      ]);
    });
    expect(fetchStub).not.toHaveBeenCalled();
  });
});
