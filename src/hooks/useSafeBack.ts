import { useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';

/** Volta uma tela; se não houver histórico (ex.: recarregou a página), vai para `fallback`. */
export function useSafeBack(fallback: Href = '/') {
  const router = useRouter();
  return useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(fallback);
    }
  }, [router, fallback]);
}
