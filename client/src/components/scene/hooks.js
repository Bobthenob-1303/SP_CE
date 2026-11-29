import { useCallback, useRef } from 'react';

// A function whose identity never changes but which always calls the latest version, so memoised
// children (like the placed objects) are not re-rendered every time the parent is.
export function useStableCallback(callback) {
  const latest = useRef(callback);
  latest.current = callback;
  return useCallback((...args) => latest.current(...args), []);
}
