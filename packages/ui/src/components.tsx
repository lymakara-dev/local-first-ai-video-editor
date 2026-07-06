import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';
import { useEffect, useRef } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'danger' | 'ghost';
}

export function Button({ variant = 'default', className = '', ...rest }: ButtonProps) {
  const v = variant === 'default' ? '' : ` ui-btn--${variant}`;
  return <button className={`ui-btn${v} ${className}`} {...rest} />;
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  label: string;
}

export function IconButton({ active, label, className = '', ...rest }: IconButtonProps) {
  return (
    <button
      className={`ui-iconbtn${active ? ' ui-iconbtn--active' : ''} ${className}`}
      title={label}
      aria-label={label}
      {...rest}
    />
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input className="ui-input" {...props} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className="ui-select" {...props} />;
}

export function Slider(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="range" className="ui-slider" {...props} />;
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  hint?: string;
}

/** Joined button group for small mutually-exclusive option sets. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="ui-segmented" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.hint}
          disabled={disabled}
          className={`ui-segmented__item${o.value === value ? ' ui-segmented__item--active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ui-field">
      <label>{label}</label>
      {children}
    </div>
  );
}

export function Panel({
  title,
  actions,
  children,
  style,
  collapsed,
  onToggleCollapsed,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  style?: React.CSSProperties;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const collapsible = onToggleCollapsed !== undefined;
  return (
    <section className={`ui-panel${collapsed ? ' ui-panel--collapsed' : ''}`} style={style}>
      <header className="ui-panel__title">
        {collapsible ? (
          <button
            type="button"
            className="ui-panel__toggle"
            aria-expanded={!collapsed}
            onClick={onToggleCollapsed}
          >
            <span className="ui-panel__chevron">{collapsed ? '▸' : '▾'}</span>
            {title}
          </button>
        ) : (
          <span>{title}</span>
        )}
        {actions}
      </header>
      {!collapsed && <div className="ui-panel__body">{children}</div>}
    </section>
  );
}

export function Dialog({
  open,
  title,
  titleActions,
  children,
  actions,
  onClose,
}: {
  open: boolean;
  title: string;
  titleActions?: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="ui-dialog" onClose={onClose}>
      <div className="ui-dialog__titlerow">
        <h2 className="ui-dialog__title">{title}</h2>
        {titleActions}
      </div>
      <div className="ui-dialog__body">{children}</div>
      <div className="ui-dialog__actions">{actions}</div>
    </dialog>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="ui-progress">
      <div className="ui-progress__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export interface ToastItem {
  id: string;
  kind: 'info' | 'error' | 'success';
  message: string;
}

export function Toasts({ items }: { items: ToastItem[] }) {
  return (
    <div className="ui-toasts">
      {items.map((t) => (
        <div
          key={t.id}
          className={`ui-toast${t.kind !== 'info' ? ` ui-toast--${t.kind}` : ''}`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
