import { useEffect, useRef } from 'react';

export function useRealtimeEvents(handlers = {}) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const source = new EventSource('/api/events');

    const eventNames = ['order:created', 'order:updated', 'table:updated', 'menu:updated', 'call:staff', 'connected'];
    const listeners = {};

    for (const name of eventNames) {
      const fn = (e) => {
        try {
          const data = JSON.parse(e.data || '{}');
          handlersRef.current?.[name]?.(data);
          handlersRef.current?.onAny?.(name, data);
        } catch {
          // ignore parse errors
        }
      };
      listeners[name] = fn;
      source.addEventListener(name, fn);
    }

    return () => {
      for (const name of eventNames) {
        source.removeEventListener(name, listeners[name]);
      }
      source.close();
    };
  }, []);
}
