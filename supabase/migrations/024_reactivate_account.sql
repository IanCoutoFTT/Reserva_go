-- ============================================================
-- 024 - Reativar a própria conta excluída
--
-- "Excluir conta" é uma exclusão lógica (profiles.deleted_at). Quem entrava de
-- novo com o mesmo e-mail só via "conta indisponível". Esta função deixa o
-- PRÓPRIO dono, já autenticado, reativar a conta pelo aplicativo.
--
-- O que volta: a conta (com o mesmo papel) e os anúncios que saíram do ar
-- junto com a exclusão. Eles voltam como 'pendente', para o administrador
-- aprovar de novo. Anúncios que a pessoa tinha apagado antes continuam fora.
-- O que NÃO volta: telefone, biografia e interesses (apagados na exclusão) e
-- as reservas que foram canceladas.
--
-- Pode rodar mais de uma vez sem problema.
-- ============================================================

CREATE OR REPLACE FUNCTION public.reactivate_my_account()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_deleted_at TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'É preciso estar logado para reativar a conta.';
  END IF;

  SELECT deleted_at INTO v_deleted_at FROM profiles WHERE id = v_uid FOR UPDATE;

  IF v_deleted_at IS NULL THEN
    RETURN FALSE; -- não existe ou já está ativa
  END IF;

  UPDATE profiles SET deleted_at = NULL WHERE id = v_uid;

  -- delete_my_account() grava tudo na mesma transação, então os anúncios
  -- tirados do ar por ela têm updated_at igual ao deleted_at do perfil.
  UPDATE properties
     SET status = 'pendente'
   WHERE owner_id = v_uid AND status = 'removido' AND updated_at = v_deleted_at;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.reactivate_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reactivate_my_account() TO authenticated;

-- Conferência:
-- SELECT proname FROM pg_proc WHERE proname = 'reactivate_my_account';
