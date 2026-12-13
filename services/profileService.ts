import { File } from 'expo-file-system';
import { imageTypeFromUri } from '../lib/imageType';
import { supabase } from '../lib/supabase';
import { Profile, PublicProfile, ServiceResult, UserRole, toResult } from './types';

// Acesso à tabela `profiles` (supabase/schema.sql). updateRole() aqui é o
// que falta pra context/AuthContext.tsx parar de trocar a role só em
// memória (ver Tarefa 6).
//
// Migração 007: email e phone deixaram de ser legíveis por SELECT direto na
// tabela (eram públicos pra qualquer um com a chave anon). Por isso nenhuma
// query aqui usa `select('*')` nem `.select()` sem colunas - elas listam só
// as colunas públicas - e o perfil completo do próprio usuário vem da função
// get_my_profile().
const PUBLIC_PROFILE_COLUMNS = 'id, name, avatar_url, role, bio, interests, created_at, updated_at, deleted_at';

/** Perfil completo (com e-mail e telefone) do usuário logado. */
export async function getMyProfile(): Promise<ServiceResult<Profile>> {
  const { data, error } = await supabase.rpc('get_my_profile').single();
  return toResult(data as Profile | null, error);
}

/** Perfil público de qualquer usuário (sem e-mail/telefone). */
export async function getProfile(id: string): Promise<ServiceResult<PublicProfile>> {
  const { data, error } = await supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', id).single();
  return toResult(data as PublicProfile | null, error);
}

/**
 * Busca vários perfis de uma vez por id (mesmo padrão de getReportsWithContext
 * em adminService.ts - `.in('id', ids)` + join no client, em vez de N queries
 * separadas). Usado pra montar a lista de "nova conversa" em
 * app/(tabs)/messages.tsx (nome/avatar de cada anfitrião distinto no
 * histórico de reservas do hóspede).
 */
export async function getProfilesByIds(ids: string[]): Promise<ServiceResult<PublicProfile[]>> {
  if (ids.length === 0) return { data: [], error: null };
  const { data, error } = await supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).in('id', ids);
  return toResult(data as PublicProfile[] | null, error);
}

export async function updateProfile(
  id: string,
  dados: Partial<Pick<Profile, 'name' | 'avatar_url' | 'phone' | 'bio' | 'interests'>>
): Promise<ServiceResult<{ id: string }>> {
  // select('id') + single() mantém o erro quando nenhuma linha é afetada (perfil
  // alheio / RLS). Não dá mais pra devolver a linha inteira (UPDATE ... RETURNING *
  // lê email/phone): quem precisa do perfil atualizado chama refreshUser().
  const { data, error } = await supabase.from('profiles').update(dados).eq('id', id).select('id').single();
  return toResult(data, error);
}

/**
 * Única forma sancionada de um usuário trocar a PRÓPRIA role. Chama a
 * function set_own_role() (supabase/schema.sql / migração 001), que é
 * SECURITY DEFINER e só afeta a linha de auth.uid() - por isso não recebe
 * mais um `id`: não é possível (nem faz sentido) trocar a role de outra
 * pessoa por aqui. UPDATE direto na coluna role NÃO funciona mais - a
 * policy profiles_self_update passou a ter um WITH CHECK que bloqueia
 * qualquer mudança de role feita fora desta function.
 */
export async function updateRole(role: UserRole): Promise<ServiceResult<Profile>> {
  if (role === 'admin') {
    // set_own_role também recusa isso (RAISE EXCEPTION lá dentro) - checamos
    // aqui antes pra falhar rápido, sem round-trip, com mensagem previsível.
    return { data: null, error: 'Não é permitido definir a própria role como admin.' };
  }

  const { data, error } = await supabase.rpc('set_own_role', { new_role: role });
  return toResult(data as Profile | null, error);
}

/**
 * Envia a foto (uri local do expo-image-picker) pro bucket "avatars" do
 * Storage (schema.sql, público) e devolve a URL pública. Caminho
 * `${userId}/timestamp.ext` pra bater com a policy de storage esperada
 * (dono só grava dentro da própria pasta - ver
 * supabase/migrations/003_avatars_storage_policies.sql).
 *
 * Usa expo-file-system (File.arrayBuffer()) em vez de fetch(uri).blob() -
 * essa segunda forma foi testada ao vivo num Android real e falhou com
 * "Network request failed" (o polyfill de Blob do fetch do React Native não
 * lida bem com upload binário pro Storage nesse OS). ArrayBuffer não passa
 * por esse polyfill e o supabase-js aceita ArrayBuffer direto no upload.
 */
export async function uploadAvatar(uri: string, userId: string): Promise<ServiceResult<string>> {
  try {
    // S-03: content-type real (os buckets só aceitam imagem - migração 008).
    const { ext: fileExt, contentType } = imageTypeFromUri(uri);
    const path = `${userId}/${Date.now()}.${fileExt}`;
    const arrayBuffer = await new File(uri).arrayBuffer();

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(path, arrayBuffer, { contentType, upsert: false });

    if (uploadError) return { data: null, error: uploadError.message };

    const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(path);
    return { data: publicUrlData.publicUrl, error: null };
  } catch (err: any) {
    return { data: null, error: err?.message ?? 'Falha ao enviar imagem.' };
  }
}

/**
 * Exclui a própria conta (soft delete) pela função delete_my_account()
 * (migrações 008/009). Teste de segurança 29/10/2026 (S-08): antes isso era um
 * UPDATE direto em deleted_at, que a RLS sempre recusava ("new row violates
 * row-level security policy") - o botão nunca funcionou. A função marca
 * deleted_at, apaga telefone/bio/interesses, cancela as reservas futuras e
 * tira do ar as cabanas do usuário. Só age sobre quem está logado: o `id` é
 * mantido na assinatura para não mudar quem chama e é devolvido no sucesso.
 */
/**
 * Reativa a conta excluída de quem está logado (migração 024).
 * data = true se reativou; false se não havia conta excluída para reativar.
 */
export async function reactivateAccount(): Promise<ServiceResult<boolean>> {
  const { data, error } = await supabase.rpc('reactivate_my_account');
  if (error) return toResult<boolean>(null, error);
  return { data: data === true, error: null };
}

export async function deleteAccount(id: string): Promise<ServiceResult<{ id: string }>> {
  const { error } = await supabase.rpc('delete_my_account');
  if (error) return toResult<{ id: string }>(null, error);
  return { data: { id }, error: null };
}
