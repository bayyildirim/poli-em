import { useState, useCallback } from 'react';

export default function useColumnResize(initialWidths) {
  const [colWidths, setColWidthsRaw] = useState(() => {
    const saved = localStorage.getItem('policiesColWidths');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const merged = { ...initialWidths };
        for (const key of Object.keys(parsed)) {
          if (typeof parsed[key] === 'number' && parsed[key] >= 50) {
            merged[key] = parsed[key];
          }
        }
        return merged;
      } catch {
        return initialWidths;
      }
    }
    return initialWidths;
  });

  const setColWidths = useCallback((updater) => {
    setColWidthsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      localStorage.setItem('policiesColWidths', JSON.stringify(next));
      return next;
    });
  }, []);

  return { colWidths, setColWidths };
}