import { useEffect, useState } from 'react';
import { usageApi } from '../services/usage.api.js';

/**
 * React hook that fetches and caches evaluated feature flags for the active organization.
 */
export function useFeatureFlags(orgId) {
  const [flags, setFlags] = useState({});
  const [details, setDetails] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const activeOrgId = orgId || localStorage.getItem('apiwatch_active_org_id');
    if (!activeOrgId) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    usageApi
      .getOrgFeatureFlags(activeOrgId)
      .then((res) => {
        if (cancelled) return;
        setFlags(res?.flags || {});
        setDetails(res?.details || []);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orgId]);

  return { flags, details, loading, error };
}

/**
 * React hook to check a single feature flag for the active organization.
 *
 * @param {string} key
 * @param {boolean} [defaultValue=false]
 * @param {string} [orgId]
 * @returns {{ enabled: boolean, loading: boolean }}
 */
export function useFeatureFlag(key, defaultValue = false, orgId = undefined) {
  const { flags, loading } = useFeatureFlags(orgId);
  const enabled = Object.prototype.hasOwnProperty.call(flags, key)
    ? Boolean(flags[key])
    : defaultValue;
  return { enabled, loading };
}
