/**
 * Authentication Context
 * Manages user authentication state, session persistence, login, register, and logout.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { APP_CONFIG } from '../constants/app.constants.js';
import { authApi } from '../services/auth.api.js';
import { OrgProvider } from './OrgContext.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);

  // Initialize session from API / localStorage
  useEffect(() => {
    async function initAuth() {
      const token = localStorage.getItem(APP_CONFIG.TOKEN_STORAGE_KEY);
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const res = await authApi.getCurrentUser();
        if (res.success && res.user) {
          setUser(res.user);
          setOrganizations(res.organizations || []);
        }
      } catch (_err) {
        // Fallback demo user if backend is offline
        const storedUser = localStorage.getItem('apiwatch_user');
        if (storedUser) {
          try {
            setUser(JSON.parse(storedUser));
          } catch (_e) {
            setUser({ id: 'demo-user', email: 'demo@apiwatch.local', name: 'Demo Engineer' });
          }
        }
      } finally {
        setLoading(false);
      }
    }

    initAuth();
  }, []);

  const login = async (email, password) => {
    try {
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
    } catch (err) {
      // In offline mode / demo fallback
      if (email === 'demo@apiwatch.local' || password === 'demo1234') {
        const demoUser = { id: 'demo-user-1', email, name: email.split('@')[0] };
        const demoOrgs = [
          { id: 'demo-org-1', name: 'Acme Reliability', slug: 'acme-reliability', role: 'OWNER' },
        ];
        localStorage.setItem(APP_CONFIG.TOKEN_STORAGE_KEY, 'demo-token');
        localStorage.setItem('apiwatch_active_org_id', demoOrgs[0].id);
        setUser(demoUser);
        setOrganizations(demoOrgs);
        return { success: true, user: demoUser, organizations: demoOrgs };
      }
      throw err;
    }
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
    if (res.organizations) {
      setOrganizations(res.organizations);
      if (res.organizations[0]) {
        localStorage.setItem('apiwatch_active_org_id', res.organizations[0].id);
      }
    }
    return res;
  };

  const logout = () => {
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
