// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from './login-form';
import { RegisterForm } from './register-form';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const answer = (status: number, body: unknown) => {
  const fetchStub = vi.fn(() => Promise.resolve(Response.json(body, { status })));
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
};

const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });

/** The text of the error linked to a field, as a screen reader hears it. */
const errorAt = (label: string) => {
  const described = screen.getByLabelText(label).getAttribute('aria-describedby');
  return described ? document.getElementById(described)?.textContent : undefined;
};

describe('login form', () => {
  it('shows errors at the fields and sends nothing', async () => {
    const fetchStub = answer(200, {});
    render(<LoginForm />);
    type('Email', 'nope');
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => {
      expect(errorAt('Email')).toBe('Enter a valid email');
    });
    expect(errorAt('Password')).toContain('Password');
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('explains a refusal', async () => {
    answer(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } });
    render(<LoginForm />);
    type('Email', 'a@example.com');
    type('Password', 'wrong-password');
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Wrong email or password');
    });
  });
});

describe('registration form', () => {
  it('puts a taken nick at its field', async () => {
    answer(409, {
      error: { code: 'CONFLICT', message: 'x', fields: [{ path: 'username', message: 'x' }] },
    });
    render(<RegisterForm />);
    type('Name', 'Anna');
    type('Username', 'anna');
    type('Email', 'a@example.com');
    type('Password', 'long-password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    await waitFor(() => {
      expect(errorAt('Username')).toBe('This username is taken');
    });
  });

  it('checks every field before sending', async () => {
    const fetchStub = answer(202, {});
    render(<RegisterForm />);
    type('Username', 'Bad Nick!');
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    await waitFor(() => {
      expect(screen.getAllByRole('alert')).toHaveLength(4);
    });
    expect(fetchStub).not.toHaveBeenCalled();
  });
});
