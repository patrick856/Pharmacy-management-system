import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import type { CurrentUser } from '../types/api';

const pharmacist: CurrentUser = {
  id: '2', username: 'demo.pharmacist', fullName: 'Salma El-Sayed (Demo Pharmacist)', role: 'Pharmacist',
};

function unauthorized(message: string) {
  return Response.json({ error: { code: 'UNAUTHORIZED', message } }, { status: 401 });
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('redirects a pharmacist to sign-in when a page request gets an expired-session response', async () => {
  window.history.replaceState(null, '', '/sales');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/auth/me')) return Response.json({ data: pharmacist });
    if (url.endsWith('/sales')) return unauthorized('Sign in to continue.');
    throw new Error(`Unexpected request: ${url}`);
  }));

  render(<App />);

  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
});

it.each(['/reports', '/reports/sales'])('redirects pharmacists from %s without requesting reports', async (path) => {
  window.history.replaceState(null, '', path);
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/auth/me')) return Response.json({ data: pharmacist });
    if (url.endsWith('/dashboard/pharmacist')) return Response.json({
      data: {
        inventory: { lowStockCount: 0, nearExpiryCount: 0, blockedCount: 0 },
        prescriptionsInQueue: { totalCount: 0, countsByStatus: {} },
      },
    });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);

  render(<App />);

  expect(await screen.findByRole('heading', { name: 'Pharmacist Dashboard' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/');
  expect(screen.queryByRole('link', { name: /reports/i })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.map(([url]) => url)).not.toEqual(expect.arrayContaining([expect.stringContaining('/reports')]));
});

it('rechecks the session when the pharmacist returns to the app and keeps sign-in errors on the form', async () => {
  window.history.replaceState(null, '', '/sales');
  let expired = false;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/auth/me')) {
      return expired ? unauthorized('Sign in to continue.') : Response.json({ data: pharmacist });
    }
    if (url.endsWith('/sales')) return Response.json({ data: [] });
    if (url.endsWith('/auth/antiforgery')) return Response.json({ data: { token: 'test-token' } });
    if (url.endsWith('/auth/login')) return unauthorized('Invalid username or password.');
    throw new Error(`Unexpected request: ${url}`);
  }));

  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Sales Ledger' })).toBeInTheDocument();
  expect(screen.getByText('Salma El-Sayed')).toBeInTheDocument();
  expect(screen.queryByText('Salma El-Sayed (Demo Pharmacist)')).not.toBeInTheDocument();
  expired = true;
  fireEvent.focus(window);

  const signIn = await screen.findByRole('button', { name: 'Sign in' });
  expect(window.location.pathname).toBe('/login');
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'sara' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'incorrect' } });
  fireEvent.click(signIn);
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password.');
  expect(window.location.pathname).toBe('/login');
});
