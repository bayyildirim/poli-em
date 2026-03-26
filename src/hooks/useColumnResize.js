import { useState } from 'react';

export default function useColumnResize(initialWidths) {
  const [colWidths, setColWidths] = useState(() => {
    const saved = localStorage.getItem('policiesColWidths');
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...initialWidths, ...parsed };
    }
    return initialWidths;
  });

  return { colWidths, setColWidths };
}