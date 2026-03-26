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
    console.log('RESIZE START', colKey, 'startX:', startX, 'startWidth:', startWidth);

    // Create a full-screen overlay to capture all mouse events
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;cursor:col-resize;background:transparent;';
    document.body.appendChild(overlay);

    overlay.onmousemove = (me) => {
      me.preventDefault();
      me.stopPropagation();
      const delta = me.clientX - startX;
      console.log('RESIZE MOVE', colKey, 'delta:', delta);
      const newWidth = Math.max(50, startWidth + delta);
      setColWidths(prev => {
        const updated = { ...prev, [colKey]: newWidth };
        localStorage.setItem('policiesColWidths', JSON.stringify(updated));
        return updated;
      });
    };

    overlay.onmouseup = () => {
      console.log('RESIZE END', colKey);
      draggingRef.current = false;
      overlay.onmousemove = null;
      overlay.onmouseup = null;
      overlay.remove();
    };
  }, []);

  return { colWidths, onMouseDown };
}