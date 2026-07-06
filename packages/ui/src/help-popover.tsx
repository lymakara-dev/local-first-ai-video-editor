import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computePlacement } from './placement.js';

export interface HelpGuide {
  title: string;
  steps: string[];
  scenarios: { name: string; how: string }[];
  note?: string;
}

const CARD = { width: 320, height: 320 };

export function HelpPopover({ guide }: { guide: HelpGuide }) {
  const id = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const open = pos !== null;

  const toggle = () => {
    if (open) return setPos(null);
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = computePlacement(
      { top: r.top, left: r.left, width: r.width, height: r.height },
      CARD,
      { width: window.innerWidth, height: window.innerHeight },
      'bottom',
    );
    setPos({ left: p.left, top: p.top });
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!cardRef.current?.contains(t) && !btnRef.current?.contains(t)) setPos(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Don't let Escape also cancel an enclosing native <dialog>.
        e.preventDefault();
        setPos(null);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    cardRef.current?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`ui-iconbtn ui-help-btn${open ? ' ui-iconbtn--active' : ''}`}
        aria-label={`Help: ${guide.title}`}
        aria-expanded={open}
        onClick={toggle}
      >
        ?
      </button>
      {open &&
        createPortal(
          // Inside a modal <dialog> the card must stay in the top layer, so
          // portal into the dialog itself rather than document.body.
          <div
            ref={cardRef}
            id={id}
            role="dialog"
            aria-label={guide.title}
            tabIndex={-1}
            className="ui-help-card"
            style={{ left: pos.left, top: pos.top }}
          >
            <h3 className="ui-help-card__title">{guide.title}</h3>
            <p className="ui-help-card__label">How to use</p>
            <ol className="ui-help-card__steps">
              {guide.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            <p className="ui-help-card__label">When to use it</p>
            <ul className="ui-help-card__scenarios">
              {guide.scenarios.map((sc, i) => (
                <li key={i}>
                  <strong>{sc.name}:</strong> {sc.how}
                </li>
              ))}
            </ul>
            {guide.note && <p className="ui-help-card__note">{guide.note}</p>}
          </div>,
          btnRef.current?.closest('dialog') ?? document.body,
        )}
    </>
  );
}
