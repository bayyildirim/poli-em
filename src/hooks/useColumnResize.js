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

    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const startX = e.clientX;
    const startWidth = colWidthsRef.current[colKey] || 120;
    draggingRef.current = true;

    const onMove = (me) => {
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

    const onUp = (me) => {
      draggingRef.current = false;
      target.releasePointerCapture(me.pointerId);
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
    };

    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
  }, []);

  return { colWidths, onMouseDown };
}