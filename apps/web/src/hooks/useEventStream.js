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

      // Listen to connected event
      es.addEventListener('connected', (e) => {
        setIsConnected(true);
        try {
          const payload = JSON.parse(e.data);
          addFeedItem({ type: 'connected', data: payload });
        } catch (_err) {}
      });

      // Listen to live service status changes (flips to DOWN or OPERATIONAL)
      es.addEventListener('service:status', (e) => {
        try {
          const data = JSON.parse(e.data);
          addFeedItem({ type: 'service:status', data });
          // Invalidate services, dashboard health, and metrics queries
          queryClient.invalidateQueries({ queryKey: ['services'] });
          queryClient.invalidateQueries({ queryKey: ['service'] });
          queryClient.invalidateQueries({ queryKey: ['monitoring'] });
          queryClient.invalidateQueries({ queryKey: ['systemHealth'] });
        } catch (_err) {}
      });

      // Listen to new incidents created
      es.addEventListener('incident:created', (e) => {
        try {
          const data = JSON.parse(e.data);
          addFeedItem({ type: 'incident:created', data });
          queryClient.invalidateQueries({ queryKey: ['incidents'] });
          queryClient.invalidateQueries({ queryKey: ['incident-metrics'] });
          queryClient.invalidateQueries({ queryKey: ['services'] });
        } catch (_err) {}
      });

      // Listen to incidents resolved
      es.addEventListener('incident:resolved', (e) => {
        try {
          const data = JSON.parse(e.data);
          addFeedItem({ type: 'incident:resolved', data });
          queryClient.invalidateQueries({ queryKey: ['incidents'] });
          queryClient.invalidateQueries({ queryKey: ['incident-metrics'] });
        } catch (_err) {}
      });

      // Listen to alert delivery notifications
      es.addEventListener('alert:sent', (e) => {
        try {
          const data = JSON.parse(e.data);
          addFeedItem({ type: 'alert:sent', data });
        } catch (_err) {}
      });

      // Listen to bulk service actions
      const bulkEvents = ['services:bulk_pause', 'services:bulk_resume', 'services:bulk_delete'];
      bulkEvents.forEach((evtName) => {
        es.addEventListener(evtName, (e) => {
          try {
            const data = JSON.parse(e.data);
            addFeedItem({ type: evtName, data });
            queryClient.invalidateQueries({ queryKey: ['services'] });
          } catch (_err) {}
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
