import { useCallback, useRef } from 'react';

export function useStableCallback(callback) {
  const latest = useRef(callback);
  latest.current = callback;
  return useCallback((...args) => latest.current(...args), []);
}
