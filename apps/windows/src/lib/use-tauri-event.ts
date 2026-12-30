import { useEffect, useEffectEvent } from 'react';
import { listen, type EventCallback } from '@tauri-apps/api/event';

/** Handles an event from Rust. The handler always sees the latest state. */
export function useTauriEvent<T>(event: string, handler: EventCallback<T>) {
  const onEvent = useEffectEvent(handler);

  useEffect(() => {
    const unlisten = listen<T>(event, (payload) => onEvent(payload));

    return () => {
      void unlisten.then((off) => off());
    };
  }, [event]);
}
