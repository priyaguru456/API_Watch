import { createContext, useContext, useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../services/api.js';

const OrgContext = createContext(null);

export function OrgProvider({ children, initialOrgs = [] }) {
  const [organizations, setOrganizations] = useState(initialOrgs);
  const [currentOrg, setCurrentOrg] = useState(null);
  const queryClient = useQueryClient();

  // Sync initial organizations
  useEffect(() => {
    if (initialOrgs && initialOrgs.length > 0) {
      setOrganizations(initialOrgs);
      const savedOrgId = localStorage.getItem('apiwatch_active_org_id');
      const found = initialOrgs.find((o) => o.id === savedOrgId) || initialOrgs[0];
      setCurrentOrg(found);
      localStorage.setItem('apiwatch_active_org_id', found.id);
    }
  }, [initialOrgs]);

  const switchOrg = (orgId, orgOverride = null) => {
    const target = orgOverride || organizations.find((o) => o.id === orgId);
    if (target) {
      setCurrentOrg(target);
      localStorage.setItem('apiwatch_active_org_id', target.id);
      // Invalidate all cached queries across the app so tenant data reloads cleanly
      queryClient.invalidateQueries();
    }
  };

  const createOrg = async (name) => {
    const res = await apiClient.post('/orgs', { name });
    if (res.success && res.organization) {
      const newOrg = { ...res.organization, role: 'OWNER' };
      setOrganizations((prev) => [...prev, newOrg]);
      switchOrg(newOrg.id, newOrg);
      return newOrg;
    }
  };

  const isViewer = currentOrg?.role === 'VIEWER';
  const canMutate = Boolean(currentOrg && currentOrg.role !== 'VIEWER');

  return (
    <OrgContext.Provider
      value={{
        organizations,
        currentOrg,
        activeOrgId: currentOrg?.id || null,
        isViewer,
        canMutate,
        switchOrg,
        createOrg,
        setOrganizations,
      }}
    >
      {children}
    </OrgContext.Provider>
  );
}

export function useOrg() {
  const context = useContext(OrgContext);
  if (!context) {
    throw new Error('useOrg must be used within an OrgProvider');
  }
  return context;
}

export default OrgProvider;
