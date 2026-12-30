// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { ThemeProvider, useTheme } from '../context/ThemeContext.jsx';
import { ThemeSwitcher } from '../components/ui/ThemeSwitcher.jsx';

function createMatchMediaMock(initialDark) {
  let matches = initialDark;
  const listeners = new Set();
  const mq = {
    get matches() {
      return matches;
    },
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_event, cb) => listeners.add(cb),
    removeEventListener: (_event, cb) => listeners.delete(cb),
    setMatches(next) {
      matches = next;
      for (const cb of listeners) cb({ matches: next });
    },
  };
  return mq;
}

function ThemeProbe() {
  const { theme, resolvedTheme, isDark } = useTheme();
  return (
    <div>
      <span data-testid="mode">{theme}</span>
      <span data-testid="resolved">{resolvedTheme}</span>
      <span data-testid="isDark">{String(isDark)}</span>
      <ThemeSwitcher showLabels />
    </div>
  );
}

describe('ThemeContext 3-mode (system / light / dark)', () => {
  let mqMock;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    mqMock = createMatchMediaMock(true);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => mqMock)
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('defaults to system mode and follows OS prefers-color-scheme live', () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('mode').textContent).toBe('system');
    expect(screen.getByTestId('resolved').textContent).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    act(() => {
      mqMock.setMatches(false);
    });

    expect(screen.getByTestId('mode').textContent).toBe('system');
    expect(screen.getByTestId('resolved').textContent).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('switches between light, dark, and system and persists choice', () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Light Mode' }));
    expect(screen.getByTestId('mode').textContent).toBe('light');
    expect(localStorage.getItem('apiwatch_theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Dark Mode' }));
    expect(screen.getByTestId('mode').textContent).toBe('dark');
    expect(localStorage.getItem('apiwatch_theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'System Default' }));
    expect(screen.getByTestId('mode').textContent).toBe('system');
    expect(localStorage.getItem('apiwatch_theme')).toBe('system');
  });
});
