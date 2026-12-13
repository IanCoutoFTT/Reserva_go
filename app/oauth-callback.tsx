import { useRouter } from 'expo-router';
import { useURL } from 'expo-linking';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { exitAuthFlow } from '../components/auth/authNavigation';
import { supabase } from '../lib/supabase';

/** De quanto em quanto tempo conferir se a sessão já existe, e quando desistir. */
const CHECK_EVERY_MS = 700;
const GIVE_UP_AFTER_MS = 12000;

// Rota: /oauth-callback (reservago://oauth-callback, ou exp://.../--/oauth-callback
// dentro do Expo Go — o "--/" é inserido automaticamente pelo Expo Go, não faz
// parte do nome do arquivo).
//
// O Google redireciona pro Supabase (callback já configurado no client OAuth),
// e o Supabase redireciona pra cá com "?code=" na URL (fluxo PKCE). Essa tela
// só troca esse código pela sessão — o AuthContext escuta
// supabase.auth.onAuthStateChange e atualiza o usuário sozinho a partir daí.
//
// No Android, quem costuma trocar o código é a própria tela de login
// (app/login.tsx), e esta aqui abre por cima sem receber a URL, ou recebe um
// código já usado. Por isso ela não depende só da URL: assim que existir uma
// sessão, sai. Antes ficava girando até a pessoa fechar o app.
export default function OAuthCallback() {
  const url = useURL();
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const handledRef = useRef(false);
  const leftRef = useRef(false);

  const leave = () => {
    if (leftRef.current) return;
    leftRef.current = true;
    exitAuthFlow(router, '/(tabs)');
  };

  const hasSession = async () => {
    const { data } = await supabase.auth.getSession();
    return !!data?.session;
  };

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(async () => {
      if (await hasSession()) {
        clearInterval(timer);
        leave();
      } else if (Date.now() - startedAt >= GIVE_UP_AFTER_MS) {
        clearInterval(timer);
        setErrorMessage('O login demorou mais que o esperado. Tente entrar novamente.');
      }
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    console.log('[oauth-callback] url atual presente?', !!url); // S-14: sem o código no log

    // Um código PKCE só pode ser trocado uma vez — evita reprocessar se este
    // efeito rodar de novo com a mesma URL.
    if (!url || handledRef.current) return;
    handledRef.current = true;

    (async () => {
      // exchangeCodeForSession espera só o código (ex.: '34e770dd-9ff9-...'),
      // não a URL inteira - passar a URL toda faz o servidor responder
      // "invalid flow state" (confirmado em depuração - ver app/login.tsx).
      const codeMatch = url.match(/[?&]code=([^&]+)/);
      const code = codeMatch ? decodeURIComponent(codeMatch[1]) : null;
      if (!code) {
        console.log('[oauth-callback] não achei "code=" na URL');
        if (await hasSession()) return leave();
        setErrorMessage('Não foi possível ler o código de autorização retornado.');
        return;
      }

      const { error } = await supabase.auth.exchangeCodeForSession(code);
      console.log('[oauth-callback] exchangeCodeForSession ->', { error: error?.message ?? null });

      if (error) {
        // Código já trocado pela tela de login: a sessão existe, então deu certo.
        if (await hasSession()) return leave();
        setErrorMessage(error.message);
        return;
      }

      leave();
    })();
  }, [url]);

  if (errorMessage) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Não foi possível entrar</Text>
        <Text style={styles.message}>{errorMessage}</Text>
        <Text style={styles.link} onPress={() => router.replace('/login')}>
          Voltar para o login
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#2D5A27" />
      <Text style={styles.message}>Concluindo login com Google…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    backgroundColor: '#fff',
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: 'bold', color: '#1F2937', textAlign: 'center' },
  message: { fontSize: 14, color: '#6B7280', textAlign: 'center' },
  link: { fontSize: 15, color: '#2D5A27', fontWeight: '600', marginTop: 10 },
});
