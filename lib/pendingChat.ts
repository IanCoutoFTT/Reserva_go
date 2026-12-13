// Conversa que a tela da cabana ("Contato") pediu para abrir na aba Mensagens.
// Guardada em memória em vez de só na rota: a aba Mensagens fica montada o tempo
// todo e o parâmetro da rota nem sempre chega até ela, o que deixava a pessoa na
// lista de conversas em vez de dentro do chat com o anfitrião.
export type PendingChat = {
  conversationId: string;
  hostName: string;
  avatar: string | null;
};

let pending: PendingChat | null = null;

export function setPendingChat(chat: PendingChat): void {
  pending = chat;
}

/** Devolve a conversa pedida e esquece, para só abrir uma vez. */
export function takePendingChat(): PendingChat | null {
  const chat = pending;
  pending = null;
  return chat;
}
