import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext(null);

function safeStorageGet(key, fallback) {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function'
    ) {
      return window.localStorage.getItem(key) || fallback;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function safeStorageSet(key, val) {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.setItem === 'function'
    ) {
      window.localStorage.setItem(key, val);
    }
  } catch {
    // ignore storage errors
  }
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => safeStorageGet('apiwatch_theme', 'dark'));

  useEffect(() => {
    safeStorageSet('apiwatch_theme', theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <ThemeContext.Provider value={{ theme, isDark: theme === 'dark', toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

export default ThemeProvider;
