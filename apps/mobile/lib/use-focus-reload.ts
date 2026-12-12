import { useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * Loads data when the screen gains focus, and again each time `trigger` changes.
 * The trigger is a counter the screen bumps from Try again, a save or a close, so the
 * counter is a real dependency here and the loader never needs a fake one.
 */
export function useFocusReload(load: () => void | (() => void), trigger: number) {
  useFocusEffect(load);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => { if (trigger > 0) latest.current(); }, [trigger]);
}
