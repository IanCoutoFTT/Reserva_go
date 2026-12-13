// Primeiro import de propósito: desliga console.log/info/debug em produção
// antes de qualquer outro módulo rodar (teste de segurança 29/10/2026, S-14).
import '../lib/productionLogs';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { StripeProvider } from '@stripe/stripe-react-native';
import { ReactElement, useEffect } from 'react';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '../context/AuthContext';
import { BookingProvider } from '../context/BookingContext';
import { FavoritesProvider } from '../context/FavoritesContext';
import { NotificationProvider } from '../context/NotificationContext';
import { ListingProvider } from '../context/ListingContext';
import { useColorScheme } from '../components/useColorScheme';
import { CARD_ENABLED, STRIPE_PUBLISHABLE_KEY } from '../lib/card';
import { installGlobalErrorHandler } from '../lib/installErrorHandler';

// Tela de erro própria: registra o erro no Supabase (migração 022) e oferece "Tentar de novo".
export { AppErrorBoundary as ErrorBoundary } from '../components/AppErrorBoundary';

// Erros não tratados do JavaScript também vão para o monitoramento (uma única vez).
installGlobalErrorHandler();

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    ...FontAwesome.font,
  });

  useEffect(() => { if (error) throw error; }, [error]);
  useEffect(() => { if (loaded) SplashScreen.hideAsync(); }, [loaded]);

  if (!loaded) return null;

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <BookingProvider>
          <FavoritesProvider>
            <NotificationProvider>
              <ListingProvider>
                <RootLayoutNav />
              </ListingProvider>
            </NotificationProvider>
          </FavoritesProvider>
        </BookingProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

// A Stripe só entra quando o cartão está ligado neste build (lib/card.ts). Desligado, o app
// nem monta o provedor: o cartão segue como antes, sem cobrar.
function WithStripe({ children }: { children: ReactElement }) {
  if (!CARD_ENABLED) return children;
  return (
    <StripeProvider publishableKey={STRIPE_PUBLISHABLE_KEY} urlScheme="reservago">
      {children}
    </StripeProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      {/* Telas claras: relógio e bateria escuros. Sem isto ficavam brancos sobre branco no APK.
          As telas de acesso trocam para claro por cima da foto e devolvem ao sair. */}
      <StatusBar style="dark" />
      <WithStripe>
      <Stack initialRouteName="(tabs)">
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        {/* Telas de acesso "Refúgio": cadastro e recuperação de senha */}
        <Stack.Screen name="register" options={{ headerShown: false }} />
        <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
        <Stack.Screen name="verify-code" options={{ headerShown: false }} />
        <Stack.Screen name="reset-password" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="select-role" options={{ headerShown: false }} />
        <Stack.Screen name="create-listing" options={{ headerShown: false }} />
        <Stack.Screen name="details" options={{ headerShown: false }} />
        <Stack.Screen name="admin-dashboard" options={{ headerShown: false }} />
        <Stack.Screen name="my-cabins" options={{ headerShown: false }} />
        {/* ✅ Nova rota de notificações */}
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="oauth-callback" options={{ headerShown: false }} />
        <Stack.Screen name="review" options={{ headerShown: false }} />
        <Stack.Screen name="pix-payment" options={{ headerShown: false }} />
        <Stack.Screen name="payout-settings" options={{ headerShown: false }} />
        <Stack.Screen name="card-payment" options={{ headerShown: false }} />
      </Stack>
      </WithStripe>
    </ThemeProvider>
  );
}