import React, { useCallback, useRef, useEffect } from 'react';

interface ResizeHandleProps {
  onResize: (delta: number) => void;
  className?: string;
}

/**
 * 可拖拽调宽手柄。
 * 放在两个面板之间，拖拽时调用 onResize(delta)。
 */
export default function ResizeHandle({ onResize, className = '' }: ResizeHandleProps) {
  const dragging = useRef(false);
  const lastX = useRef(0);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = true;
    lastX.current = e.clientX;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      const delta = e.clientX - lastX.current;
      lastX.current = e.clientX;
      onResize(delta);
    };
    const onMouseUp = () => {
      dragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, [onResize]);

  return (
    <div
      onMouseDown={onMouseDown}
      className={`w-1 hover:w-1.5 bg-transparent hover:bg-primary/30 cursor-col-resize flex-shrink-0 transition-all duration-150 z-10 ${className}`}
    />
  );
}
