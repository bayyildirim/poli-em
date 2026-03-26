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

    // Create a full-screen overlay to capture all mouse events reliably
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;cursor:col-resize;';
    document.body.appendChild(overlay);

    const onMove = (me) => {
      me.preventDefault();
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
      overlay.remove();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);

  return { colWidths, onMouseDown };
}