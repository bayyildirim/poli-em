import { useState, useCallback, useRef, useEffect } from 'react';

export default function useColumnResize(initialWidths) {
  const [colWidths, setColWidths] = useState(() => {
    const saved = localStorage.getItem('policiesColWidths');
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...initialWidths, ...parsed };
    }
    return initialWidths;
  });

  const dragRef = useRef(null); // { colKey, startX, startWidth }

  const onResizeStart = useCallback((colKey, clientX) => {
    const currentWidths = { ...colWidths };
    // Read latest from state via functional approach
    setColWidths(prev => {
      dragRef.current = { colKey, startX: clientX, startWidth: prev[colKey] || 120 };
      return prev;
    });
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  }, []);

  useEffect(() => {
    const onMove = (e) => {
      const drag = dragRef.current;
      if (!drag) return;
      const delta = e.detail.clientX - drag.startX;
      const newWidth = Math.max(50, drag.startWidth + delta);
      setColWidths(prev => {
        const updated = { ...prev, [drag.colKey]: newWidth };
        localStorage.setItem('policiesColWidths', JSON.stringify(updated));
        return updated;
      });
    };

    const onEnd = () => {
      dragRef.current = null;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };

    window.addEventListener('col-resize-move', onMove);
    window.addEventListener('col-resize-end', onEnd);
    return () => {
      window.removeEventListener('col-resize-move', onMove);
      window.removeEventListener('col-resize-end', onEnd);
    };
  }, []);

  return { colWidths, onResizeStart };
}