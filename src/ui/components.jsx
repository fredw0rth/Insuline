// Shared UI primitives.
//
// React is a global from vendor/react.production.min.js, so there is nothing to
// import — JSX compiles to React.createElement, which resolves against it.

const { useEffect, useRef } = React;

/**
 * A banner. `tone` is one of info | ok | warn | danger.
 *
 * Every tone carries an icon as well as a colour: brief §2 calls for use in poor
 * light and in a hurry, and colour alone is a weak signal in both.
 */
export function Banner({ tone = 'info', title, children, icon }) {
  const icons = { info: 'i', ok: '✓', warn: '!', danger: '!' };
  return (
    <div className={`banner banner--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <span className="banner__icon" aria-hidden="true">
        {icon ?? icons[tone]}
      </span>
      <div className="banner__body">
        {title ? <p className="banner__title">{title}</p> : null}
        {children}
      </div>
    </div>
  );
}

/** The "not set" pill. Used wherever a clinical value has no value yet. */
export function NotSet({ children = 'Not set' }) {
  return <span className="notset">{children}</span>;
}

/**
 * A labelled numeric input.
 *
 * Empty string is preserved as empty, never coerced to 0 — a field the user has not
 * filled in must stay visibly unfilled (brief §1.2). `inputMode="decimal"` gets the
 * numeric keypad on iOS without the stepper arrows of a bare number input.
 */
export function NumberField({ label, hint, unit, value, onChange, error, placeholder, id, step }) {
  const fieldId = id || `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  const isEmpty = value === null || value === undefined || value === '';

  return (
    <label className="field" htmlFor={fieldId}>
      <span className="field__label">{label}</span>
      {hint ? <span className="field__hint">{hint}</span> : null}
      <span className="field__row">
        <input
          id={fieldId}
          type="text"
          inputMode="decimal"
          step={step}
          value={isEmpty ? '' : String(value)}
          placeholder={placeholder ?? 'Not set'}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? 'true' : undefined}
        />
        {unit ? <span className="field__unit">{unit}</span> : null}
      </span>
      {isEmpty && !error ? (
        <span className="field__hint" style={{ marginTop: 6 }}>
          <NotSet />
        </span>
      ) : null}
      {error ? <span className="field__error">{error}</span> : null}
    </label>
  );
}

export function SelectField({ label, hint, value, onChange, options, id }) {
  const fieldId = id || `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <label className="field" htmlFor={fieldId}>
      <span className="field__label">{label}</span>
      {hint ? <span className="field__hint">{hint}</span> : null}
      <select id={fieldId} value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function KeyValue({ label, children }) {
  return (
    <div className="kv">
      <span className="kv__key">{label}</span>
      <span className="kv__value">{children}</span>
    </div>
  );
}

/**
 * A modal. Used only for confirmations that destroy or overwrite data, which in
 * Phase 1 means exactly one thing: restoring from a backup.
 */
export function Modal({ title, children, onDismiss }) {
  const ref = useRef(null);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onDismiss();
    };
    document.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onDismiss]);

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <h2 className="modal__title">{title}</h2>
        {children}
      </div>
    </div>
  );
}
