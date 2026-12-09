import { useEffect, useState, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useOrg } from '../context/OrgContext.jsx';
import { useAuth } from './useAuth.js';
import { getEventsSseUrl } from '../services/api.js';

/**
 * useEventStream Hook
 * Subscribes to backend Server-Sent Events (SSE) with Redis fan-out.
 * Automatically invalidates relevant React Query caches on live updates
 * and maintains a real-time event feed.
 */
export function useEventStream() {
  const { currentOrg } = useOrg();
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const [isConnected, setIsConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState(null);
  const [eventFeed, setEventFeed] = useState([]);
  const eventSourceRef = useRef(null);

  const addFeedItem = useCallback((event) => {
    setLastEvent(event);
    setEventFeed((prev) => [
      {
        id: event.id || Math.random().toString(36).substring(7),
        type: event.type,
        data: event.data,
        timestamp: event.timestamp || new Date().toISOString(),
      },
      ...prev.slice(0, 29), // retain last 30 live events
    ]);
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !currentOrg?.id) {
      setIsConnected(false);
      return;
    }

    const sseUrl = getEventsSseUrl(currentOrg.id);
    let es;

    try {
      es = new EventSource(sseUrl);
      eventSourceRef.current = es;

      es.onopen = () => {
        setIsConnected(true);
      };

      es.onerror = () => {
        setIsConnected(false);
      };

      const parsePayload = (eventName, raw) => {
        try {
          return JSON.parse(raw);
        } catch (err) {
          console.warn(`[useEventStream] Failed to parse "${eventName}" SSE payload:`, err);
          return null;
        }
      };

      // Listen to connected event
      es.addEventListener('connected', (e) => {
        setIsConnected(true);
        const payload = parsePayload('connected', e.data);
        if (payload) addFeedItem({ type: 'connected', data: payload });
      });

      // Listen to live service status changes (flips to DOWN or OPERATIONAL)
      es.addEventListener('service:status', (e) => {
        const data = parsePayload('service:status', e.data);
        if (!data) return;
        addFeedItem({ type: 'service:status', data });
        // Invalidate services, dashboard health, and metrics queries
        queryClient.invalidateQueries({ queryKey: ['services'] });
        queryClient.invalidateQueries({ queryKey: ['service'] });
        queryClient.invalidateQueries({ queryKey: ['monitoring'] });
        queryClient.invalidateQueries({ queryKey: ['systemHealth'] });
      });

      // Listen to new incidents created
      es.addEventListener('incident:created', (e) => {
        const data = parsePayload('incident:created', e.data);
        if (!data) return;
        addFeedItem({ type: 'incident:created', data });
        queryClient.invalidateQueries({ queryKey: ['incidents'] });
        queryClient.invalidateQueries({ queryKey: ['incident-metrics'] });
        queryClient.invalidateQueries({ queryKey: ['services'] });
      });

      // Listen to incidents resolved
      es.addEventListener('incident:resolved', (e) => {
        const data = parsePayload('incident:resolved', e.data);
        if (!data) return;
        addFeedItem({ type: 'incident:resolved', data });
        queryClient.invalidateQueries({ queryKey: ['incidents'] });
        queryClient.invalidateQueries({ queryKey: ['incident-metrics'] });
      });

      // Listen to alert delivery notifications
      es.addEventListener('alert:sent', (e) => {
        const data = parsePayload('alert:sent', e.data);
        if (data) addFeedItem({ type: 'alert:sent', data });
      });

      // Listen to bulk service actions
      const bulkEvents = ['services:bulk_pause', 'services:bulk_resume', 'services:bulk_delete'];
      bulkEvents.forEach((evtName) => {
        es.addEventListener(evtName, (e) => {
          const data = parsePayload(evtName, e.data);
          if (!data) return;
          addFeedItem({ type: evtName, data });
          queryClient.invalidateQueries({ queryKey: ['services'] });
        });
      });
    } catch (_err) {
      setIsConnected(false);
    }

    return () => {
      if (es) {
        es.close();
      }
      setIsConnected(false);
    };
  }, [currentOrg?.id, isAuthenticated, queryClient, addFeedItem]);

  return {
    isConnected,
    lastEvent,
    eventFeed,
  };
}

export default useEventStream;
