import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform } from 'react-native';
import { GameProvider, useGame } from '../context/GameContext';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Aplica a orientação escolhida nas configurações (vertical por padrão). */
function OrientationController() {
  const { settings } = useGame();
  const mode = settings.orientationMode;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    ScreenOrientation.lockAsync(
      mode === 'landscape'
        ? ScreenOrientation.OrientationLock.LANDSCAPE
        : ScreenOrientation.OrientationLock.PORTRAIT_UP
    ).catch(() => {});
  }, [mode]);

  return null;
}

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <GameProvider>
        <OrientationController />
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: '#090D16' },
            animation: 'fade',
            animationDuration: 150,
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="play" />
          <Stack.Screen name="multiplayer" />
          <Stack.Screen name="credits" />
          <Stack.Screen name="levels" />
          <Stack.Screen name="phases" />
          <Stack.Screen name="procedural" />
          <Stack.Screen name="game" />
          <Stack.Screen name="records" />
          <Stack.Screen name="settings" />
        </Stack>
      </GameProvider>
    </SafeAreaProvider>
  );
}
