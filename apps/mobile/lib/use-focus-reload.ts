import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * Loads data when the screen gains focus, and again each time `trigger` changes while the screen is focused.
 * The trigger is a counter the screen bumps from Try again, a save or a close, so the
 * counter is a real dependency here and the loader never needs a fake one.
 * A bump from a child screen that covers this one is ignored: the focus load covers it on return.
 */
export function useFocusReload(load: () => void | (() => void), trigger: number) {
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));
  useFocusEffect(load);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => { if (trigger > 0 && focused.current) latest.current(); }, [trigger]);
}
