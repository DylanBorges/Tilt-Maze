import { useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';

/**
 * Volta para a tela "pai" (`parent`) sem depender do histórico: se ela já estiver
 * na pilha, fecha as telas acima dela; senão, navega até ela.
 * Com `useHistory`, volta uma tela (útil quando há mais de uma origem possível,
 * como Configurações, aberta pelo menu ou pela pausa do jogo).
 */
export function useSafeBack(parent: Href = '/', useHistory = false) {
  const router = useRouter();
  return useCallback(() => {
    if (useHistory && router.canGoBack()) {
      router.back();
    } else {
      router.dismissTo(parent);
    }
  }, [router, parent, useHistory]);
}
