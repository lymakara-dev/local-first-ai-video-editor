import { useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { computePlacement, type Placement } from './placement.js';

export interface TooltipProps {
  content: ReactNode;
  placement?: Placement;
  children: ReactElement;
}

// Estimated max card size; CSS caps the real width and wraps text.
const CARD = { width: 260, height: 96 };

export function Tooltip({ content, placement = 'top', children }: TooltipProps) {
  const id = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const show = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const p = computePlacement(
        { top: r.top, left: r.left, width: r.width, height: r.height },
        CARD,
        { width: window.innerWidth, height: window.innerHeight },
        placement,
      );
      setPos({ left: p.left, top: p.top });
    }, 150);
  };
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    setPos(null);
  };

  return (
    <span
      ref={triggerRef}
      className="ui-tooltip-trigger"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(e) => {
        if (e.key === 'Escape') hide();
      }}
      aria-describedby={pos ? id : undefined}
    >
      {children}
      {pos &&
        createPortal(
          <span role="tooltip" id={id} className="ui-tooltip" style={{ left: pos.left, top: pos.top }}>
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
}
