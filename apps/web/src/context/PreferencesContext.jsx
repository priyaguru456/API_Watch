import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { preferencesApi } from '../services/preferences.api.js';
import { safeGetItem, safeSetItem } from '../utils/storage.js';
import { useTheme } from './ThemeContext.jsx';

const PreferencesContext = createContext(null);

const STORAGE_KEY = 'apiwatch_preferences';

const DEFAULT_PREFS = {
  theme: 'system',
  density: 'comfortable',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  defaultTimeRange: '24h',
  reducedMotion: 'system',
};

export function PreferencesProvider({ children }) {
  const { setTheme } = useTheme();
  const [preferences, setPreferences] = useState(() => {
    const saved = safeGetItem(STORAGE_KEY);
    if (saved) {
      try {
        return { ...DEFAULT_PREFS, ...JSON.parse(saved) };
      } catch {
        return DEFAULT_PREFS;
      }
    }
    return DEFAULT_PREFS;
  });

  // Apply density & reducedMotion classes on <html> and keep theme preference synced
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.density === 'compact') {
      root.classList.add('compact');
    } else {
      root.classList.remove('compact');
    }

    if (preferences.reducedMotion === 'reduce') {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }

    safeSetItem(STORAGE_KEY, JSON.stringify(preferences));
  }, [preferences]);

  // Hydrate from API when authenticated
  useEffect(() => {
    const token = safeGetItem('apiwatch_access_token');
    if (!token) return;
    preferencesApi
      .get()
      .then((res) => {
        if (res?.data?.preferences) {
          const next = res.data.preferences;
          setPreferences((prev) => ({ ...prev, ...next }));
          if (next.theme === 'system' || next.theme === 'light' || next.theme === 'dark') {
            setTheme(next.theme);
          }
        }
      })
      .catch(() => {});
  }, [setTheme]);

  const updatePreferences = useCallback(
    async (patch) => {
      setPreferences((prev) => ({ ...prev, ...patch }));
      if (patch.theme === 'system' || patch.theme === 'light' || patch.theme === 'dark') {
        setTheme(patch.theme);
      }
      const token = safeGetItem('apiwatch_access_token');
      if (token) {
        try {
          const res = await preferencesApi.update(patch);
          if (res?.data?.preferences) {
            setPreferences((prev) => ({ ...prev, ...res.data.preferences }));
          }
        } catch {
          // Keep local optimistic update
        }
      }
    },
    [setTheme]
  );

  return (
    <PreferencesContext.Provider value={{ preferences, updatePreferences }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider');
  return ctx;
}

export default PreferencesProvider;
