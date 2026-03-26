import { useState } from 'react';

export default function useColumnResize(initialWidths) {
  const [colWidths, setColWidths] = useState(() => {
    const saved = localStorage.getItem('policiesColWidths');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Merge: use saved value only if it's a reasonable number, otherwise use default
        const merged = { ...initialWidths };
        for (const key of Object.keys(merged)) {
          if (typeof parsed[key] === 'number' && parsed[key] >= 50) {
            merged[key] = parsed[key];
          }
        }
        // Also keep any extra keys from saved that aren't in initialWidths
        for (const key of Object.keys(parsed)) {
          if (!(key in merged) && typeof parsed[key] === 'number' && parsed[key] >= 50) {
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

  return { colWidths, setColWidths };
}