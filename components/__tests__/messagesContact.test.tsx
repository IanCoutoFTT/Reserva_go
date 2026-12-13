// Botão "Contato" da cabana: precisa abrir a conversa com o anfitrião, inclusive
// na segunda vez. A aba Mensagens fica montada o tempo todo e lembrava que já
// tinha aberto aquela conversa, então mostrava só a lista.
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

let mockParams: { conversationId?: string } = {};
const mockRouter = {
  push: jest.fn(),
  setParams: jest.fn((p: { conversationId?: string }) => {
    mockParams = { ...mockParams, ...p };
  }),
};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

const mockUser = { id: 'guest-uuid', role: 'hospede' };
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../../context/NotificationContext', () => ({ useNotifications: () => ({ refresh: jest.fn() }) }));
jest.mock('../../lib/useOnAppActive', () => ({ useOnAppActive: jest.fn() }));
jest.mock('../../lib/useTypingIndicator', () => ({
  useTypingIndicator: () => ({ otherTyping: false, notifyTyping: jest.fn() }),
}));
jest.mock('../../components/ChatImage', () => ({ ChatImage: () => null }));
jest.mock('../../services/chatImageService', () => ({ sendImageMessage: jest.fn() }));
jest.mock('../../services/bookingService', () => ({ getBookingsByGuest: jest.fn() }));
jest.mock('../../services/profileService', () => ({ getProfilesByIds: jest.fn() }));
jest.mock('../../services/notificationService', () => ({ markMessageNotificationsAsRead: jest.fn() }));
jest.mock('../../services/supportService', () => ({
  getOrCreateSupportConversation: jest.fn(),
  getSupportAdminId: jest.fn(() => Promise.resolve({ data: null, error: null })),
}));
jest.mock('../../services/messageService', () => ({
  getConversations: jest.fn(),
  getMessages: jest.fn(),
  getOrCreateConversation: jest.fn(),
  getUnreadConversationIds: jest.fn(() => Promise.resolve({ data: [], error: null })),
  markAsRead: jest.fn(),
  sendMessage: jest.fn(),
  subscribeToMessages: jest.fn(() => jest.fn()),
}));

import MessagesScreen from '../../app/(tabs)/messages';
import { getConversations, getMessages } from '../../services/messageService';
import { setPendingChat } from '../../lib/pendingChat';

// A primeira renderização da tela é lenta (carrega ícones e módulos) e, no servidor
// do CI com vários testes em paralelo, passava dos 5 s padrão do Jest.
jest.setTimeout(30000);

const conversation = {
  id: 'conv-1',
  guest_id: 'guest-uuid',
  host_id: 'host-uuid',
  last_message: null,
  last_message_at: null,
  host: { name: 'Marina Anfitriã', avatar_url: null },
  guest: { name: 'Hóspede', avatar_url: null },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  (getConversations as jest.Mock).mockResolvedValue({ data: [conversation], error: null });
  (getMessages as jest.Mock).mockResolvedValue({
    data: [{ id: 'm1', sender_id: 'host-uuid', content: 'Olá, posso ajudar?', read_at: '2026-12-01' }],
    error: null,
  });
});

it('chegando pelo "Contato": abre a conversa direto e consome o parâmetro', async () => {
  mockParams = { conversationId: 'conv-1' };
  render(<MessagesScreen />);

  await waitFor(() => expect(screen.getByText('Olá, posso ajudar?')).toBeTruthy(), { timeout: 15000 });
  expect(mockRouter.setParams).toHaveBeenCalledWith({ conversationId: '' });
});

it('segundo "Contato" na mesma conversa, depois de fechar: abre de novo', async () => {
  mockParams = { conversationId: 'conv-1' };
  const view = render(<MessagesScreen />);
  await waitFor(() => expect(getMessages).toHaveBeenCalledTimes(1));

  // a tela se atualiza com o parâmetro já limpo; depois chega um novo toque
  await act(async () => view.rerender(<MessagesScreen />));
  mockParams = { conversationId: 'conv-1' };
  await act(async () => view.rerender(<MessagesScreen />));

  await waitFor(() => expect(getMessages).toHaveBeenCalledTimes(2));
});

it('sem parâmetro: mostra a lista, sem abrir conversa sozinho', async () => {
  render(<MessagesScreen />);

  await waitFor(() => expect(screen.getByText('Marina Anfitriã')).toBeTruthy());
  expect(getMessages).not.toHaveBeenCalled();

  fireEvent.press(screen.getByText('Marina Anfitriã'));
  await waitFor(() => expect(getMessages).toHaveBeenCalledWith('conv-1'));
});

it('parâmetro da rota não chegou, mas o pedido do "Contato" está guardado: abre o chat mesmo assim', async () => {
  // conversa nova, que nem aparece na lista ainda
  setPendingChat({ conversationId: 'conv-novo', hostName: 'Dona Cabana', avatar: null });
  render(<MessagesScreen />);

  await waitFor(() => expect(getMessages).toHaveBeenCalledWith('conv-novo'));
  expect(screen.getAllByText('Dona Cabana').length).toBeGreaterThan(0);
});
