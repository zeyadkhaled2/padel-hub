'use client';

import { useEffect, type ReactNode } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';

function ThemeMetaSync() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const mode = resolvedTheme === 'light' ? 'light' : 'dark';
    const color = mode === 'light' ? '#ffffff' : '#0b0b0d';

    let colorSchemeMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="color-scheme"]',
    );
    if (!colorSchemeMeta) {
      colorSchemeMeta = document.createElement('meta');
      colorSchemeMeta.name = 'color-scheme';
      document.head.append(colorSchemeMeta);
    }
    colorSchemeMeta.content = mode;

    const themeColorMetas = document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    if (themeColorMetas.length > 0) {
      themeColorMetas.forEach((meta) => {
        if (!meta.media) meta.content = color;
      });
    }
    let activeThemeMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"][data-raketna-theme-sync]',
    );
    if (!activeThemeMeta) {
      activeThemeMeta = document.createElement('meta');
      activeThemeMeta.name = 'theme-color';
      activeThemeMeta.setAttribute('data-raketna-theme-sync', 'true');
      document.head.append(activeThemeMeta);
    }
    activeThemeMeta.content = color;
  }, [resolvedTheme]);

  return null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="data-theme"
      defaultTheme="dark"
      enableSystem={false}
    >
      <ThemeMetaSync />
      {children}
    </NextThemesProvider>
  );
}
