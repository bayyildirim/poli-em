import { useState, useCallback, useRef } from 'react';

export default function useColumnResize(initialWidths) {
  const [colWidths, setColWidths] = useState(() => {
    const saved = localStorage.getItem('policiesColWidths');
    return saved ? JSON.parse(saved) : initialWidths;
  });
  const dragging = useRef(null);

  const onMouseDown = useCallback((colKey, e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = colWidths[colKey] || 120;
    dragging.current = colKey;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (me) => {
      const newWidth = Math.max(50, startWidth + me.clientX - startX);
      setColWidths(prev => {
        const updated = { ...prev, [colKey]: newWidth };
        localStorage.setItem('policiesColWidths', JSON.stringify(updated));
        return updated;
      });
    };

    const onUp = () => {
      dragging.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [colWidths]);

  return { colWidths, onMouseDown };
}