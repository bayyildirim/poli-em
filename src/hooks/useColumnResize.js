import { useState, useCallback, useRef, useEffect } from 'react';

export default function useColumnResize(initialWidths) {
  const [colWidths, setColWidths] = useState(() => {
    const saved = localStorage.getItem('policiesColWidths');
    if (saved) {
      const parsed = JSON.parse(saved);
      // Merge saved with initial so new columns get defaults
      return { ...initialWidths, ...parsed };
    }
    return initialWidths;
  });

  const colWidthsRef = useRef(colWidths);
  useEffect(() => {
    colWidthsRef.current = colWidths;
  }, [colWidths]);

  const onMouseDown = useCallback((colKey, e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = colWidthsRef.current[colKey] || 120;

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (me) => {
      me.preventDefault();
      const newWidth = Math.max(50, startWidth + me.clientX - startX);
      setColWidths(prev => {
        const updated = { ...prev, [colKey]: newWidth };
        localStorage.setItem('policiesColWidths', JSON.stringify(updated));
        return updated;
      });
    };

    const onUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
    };

    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup', onUp, true);
  }, []);

  return { colWidths, onMouseDown };
}