import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../constants/routes.js';
import { useTheme } from '../context/ThemeContext.jsx';

export const SHORTCUT_DEFINITIONS = [
  { keys: 'Cmd/Ctrl + K', description: 'Open Command Palette' },
  { keys: '?', description: 'Toggle Keyboard Shortcuts Help' },
  { keys: 'g then d', description: 'Go to Command Center (Dashboards)' },
  { keys: 'g then s', description: 'Go to Services' },
  { keys: 'g then i', description: 'Go to Incidents' },
  { keys: 'g then p', description: 'Go to Deployments' },
  { keys: 'g then l', description: 'Go to Logs Explorer' },
  { keys: 'g then t', description: 'Go to Traces' },
  { keys: 'g then a', description: 'Go to Alerting' },
  { keys: 'g then ,', description: 'Go to Settings' },
  { keys: 't', description: 'Switch Theme (Dark / Light)' },
];

export function useKeyboardShortcuts({ onOpenPalette, onToggleShortcuts }) {
  const navigate = useNavigate();
  const { toggleTheme } = useTheme();
  const pendingGRef = useRef(false);
  const timerRef = useRef(null);

  useEffect(() => {
    const isTypingTarget = (el) => {
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };

    const onKeyDown = (e) => {
      // Cmd/Ctrl + K works everywhere
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenPalette?.();
        return;
      }

      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        onToggleShortcuts?.();
        return;
      }

      if (pendingGRef.current) {
        pendingGRef.current = false;
        clearTimeout(timerRef.current);
        const k = e.key.toLowerCase();
        const routeMap = {
          d: ROUTES.DASHBOARD,
          s: ROUTES.SERVICES,
          i: ROUTES.INCIDENTS,
          p: ROUTES.DEPLOYMENTS,
          l: ROUTES.LOGS,
          t: ROUTES.TRACES,
          a: ROUTES.ALERTING,
          ',': ROUTES.SETTINGS,
        };
        if (routeMap[k]) {
          e.preventDefault();
          navigate(routeMap[k]);
        }
        return;
      }

      if (e.key.toLowerCase() === 'g') {
        pendingGRef.current = true;
        timerRef.current = setTimeout(() => {
          pendingGRef.current = false;
        }, 900);
        return;
      }

      if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        toggleTheme();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearTimeout(timerRef.current);
    };
  }, [navigate, toggleTheme, onOpenPalette, onToggleShortcuts]);
}
