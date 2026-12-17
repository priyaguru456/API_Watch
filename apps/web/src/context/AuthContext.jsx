/**
 * Authentication Context
 * Manages user authentication state, session persistence, login, register, and logout.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { APP_CONFIG } from '../constants/app.constants.js';
import { authApi } from '../services/auth.api.js';
import { safeGetItem, safeRemoveItem, safeSetItem } from '../utils/storage.js';
import { OrgProvider } from './OrgContext.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function initAuth() {
      const token = safeGetItem(APP_CONFIG.TOKEN_STORAGE_KEY);
      if (!token) {
        if (active) setLoading(false);
        return;
      }

      try {
        const res = await authApi.getCurrentUser();
        if (active && res?.user) {
          setUser(res.user);
          setOrganizations(res.organizations || []);
          safeSetItem('apiwatch_user', JSON.stringify(res.user));
        }
      } catch (_err) {
        safeRemoveItem(APP_CONFIG.TOKEN_STORAGE_KEY);
        safeRemoveItem('apiwatch_active_org_id');
        safeRemoveItem('apiwatch_user');
        if (active) {
          setUser(null);
          setOrganizations([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    initAuth();
    return () => {
      active = false;
    };
  }, []);

  const login = async (email, password) => {
    const res = await authApi.login({ email, password });
    if (res.accessToken) {
      localStorage.setItem(APP_CONFIG.TOKEN_STORAGE_KEY, res.accessToken);
    }
    if (res.user) {
      setUser(res.user);
      localStorage.setItem('apiwatch_user', JSON.stringify(res.user));
    }
    if (res.organizations && res.organizations.length > 0) {
      setOrganizations(res.organizations);
      localStorage.setItem('apiwatch_active_org_id', res.organizations[0].id);
    }
    return res;
  };

  const register = async (userData) => {
    const res = await authApi.register(userData);
    if (res.accessToken) {
      localStorage.setItem(APP_CONFIG.TOKEN_STORAGE_KEY, res.accessToken);
    }
    if (res.user) {
      setUser(res.user);
      localStorage.setItem('apiwatch_user', JSON.stringify(res.user));
    }
    const orgs =
      res.organizations ||
      (res.organization ? [{ ...res.organization, role: res.organization.role || 'OWNER' }] : []);
    if (orgs.length > 0) {
      setOrganizations(orgs);
      localStorage.setItem('apiwatch_active_org_id', orgs[0].id);
    }
    return res;
  };

  const logout = () => {
    authApi.logout().catch(() => {});
    localStorage.removeItem(APP_CONFIG.TOKEN_STORAGE_KEY);
    localStorage.removeItem('apiwatch_active_org_id');
    localStorage.removeItem('apiwatch_user');
    setUser(null);
    setOrganizations([]);
  };

  const value = {
    user,
    organizations,
    isAuthenticated: Boolean(user),
    loading,
    login,
    register,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      <OrgProvider initialOrgs={organizations}>{children}</OrgProvider>
    </AuthContext.Provider>
  );
}

export function useAuthContext() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuthContext must be used within an AuthProvider');
  }
  return context;
}

export default AuthProvider;
