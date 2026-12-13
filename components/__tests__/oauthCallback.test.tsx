// Retorno do login com Google (app/oauth-callback.tsx). A tela ficava girando
// para sempre quando abria sem a URL, ou com um código que a tela de login já
// tinha usado; a pessoa só entrava depois de fechar e abrir o app.
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';

const mockRouter = {
  replace: jest.fn(),
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
};
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

let mockUrl: string | null = null;
jest.mock('expo-linking', () => ({ useURL: () => mockUrl }));

jest.mock('../../lib/supabase', () => ({
  supabase: { auth: { getSession: jest.fn(), exchangeCodeForSession: jest.fn() } },
}));

import OAuthCallback from '../../app/oauth-callback';
import { supabase } from '../../lib/supabase';

const getSession = supabase.auth.getSession as jest.Mock;
const exchange = supabase.auth.exchangeCodeForSession as jest.Mock;
const withSession = { data: { session: { user: { id: 'u1' } } } };
const noSession = { data: { session: null } };

const advance = async (ms: number) => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockUrl = null;
  getSession.mockResolvedValue(noSession);
  exchange.mockResolvedValue({ error: null });
});

afterEach(() => {
  jest.useRealTimers();
});

it('sem URL, mas a tela de login já criou a sessão: sai sozinha', async () => {
  getSession.mockResolvedValue(withSession);
  render(<OAuthCallback />);
  await advance(1000);

  expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
  expect(exchange).not.toHaveBeenCalled();
});

it('código já usado, mas há sessão: entra em vez de mostrar erro', async () => {
  mockUrl = 'reservago://oauth-callback?code=abc';
  exchange.mockResolvedValue({ error: { message: 'invalid flow state' } });
  getSession.mockResolvedValue(withSession);
  render(<OAuthCallback />);
  await advance(1000);

  expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
  expect(screen.queryByText('Não foi possível entrar')).toBeNull();
});

it('navega uma única vez, mesmo com as duas verificações dando certo', async () => {
  mockUrl = 'reservago://oauth-callback?code=abc';
  getSession.mockResolvedValue(withSession);
  render(<OAuthCallback />);
  await advance(3000);

  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
});

it('código inválido e sem sessão: mostra o erro com o caminho de volta', async () => {
  mockUrl = 'reservago://oauth-callback?code=abc';
  exchange.mockResolvedValue({ error: { message: 'invalid flow state' } });
  render(<OAuthCallback />);
  await advance(1000);

  expect(screen.getByText('Não foi possível entrar')).toBeTruthy();
  expect(screen.getByText('Voltar para o login')).toBeTruthy();
});

it('nada acontece: desiste depois de 12 segundos em vez de girar para sempre', async () => {
  render(<OAuthCallback />);
  await advance(5000);
  expect(screen.getByText('Concluindo login com Google…')).toBeTruthy();

  await advance(9000);
  expect(screen.getByText(/demorou mais que o esperado/)).toBeTruthy();
  expect(mockRouter.replace).not.toHaveBeenCalled();
});
