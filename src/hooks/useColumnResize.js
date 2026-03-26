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

  const draggingRef = useRef(false);

  const onMouseDown = useCallback((colKey, e) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = colWidthsRef.current[colKey] || 120;
    draggingRef.current = true;

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const onMove = (me) => {
      if (!draggingRef.current) return;
      me.preventDefault();
      me.stopPropagation();
      const delta = me.clientX - startX;
      const newWidth = Math.max(50, startWidth + delta);
      setColWidths(prev => {
        const updated = { ...prev, [colKey]: newWidth };
        localStorage.setItem('policiesColWidths', JSON.stringify(updated));
        return updated;
      });
    };

    const onUp = () => {
      draggingRef.current = false;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
    };

    // Listen to both pointer and mouse events for maximum compatibility
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup', onUp, true);
  }, []);

  return { colWidths, onMouseDown };
}