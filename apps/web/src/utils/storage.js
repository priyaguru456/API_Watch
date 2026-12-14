/**
 * Safe Storage Helper
 * Guards localStorage access against SSR, restricted iframes, or Node test environments.
 */
export function safeGetItem(key, fallback = null) {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function'
    ) {
      const val = window.localStorage.getItem(key);
      return val !== null ? val : fallback;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function safeSetItem(key, value) {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.setItem === 'function'
    ) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors
  }
}

export function safeRemoveItem(key) {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.removeItem === 'function'
    ) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}
