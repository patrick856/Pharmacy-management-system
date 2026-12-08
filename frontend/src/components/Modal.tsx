import React, { useEffect, useId, useState } from 'react';
import styles from './Modal.module.css';

export type ModalTone = 'primary' | 'danger' | 'warn';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  tone?: ModalTone;
  wide?: boolean;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function Modal({
  open,
  title,
  subtitle,
  tone = 'primary',
  wide = false,
  onClose,
  footer,
  children,
}: ModalProps) {
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const toneClass =
    tone === 'danger' ? styles.dialogDanger : tone === 'warn' ? styles.dialogWarn : '';

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? descId : undefined}
        className={`${styles.dialog} ${wide ? styles.dialogWide : ''} ${toneClass}`}
      >
        <div className={styles.header}>
          <div className={styles.titleWrap}>
            <h2 id={titleId} className={styles.title}>{title}</h2>
            {subtitle && <p id={descId} className={styles.subtitle}>{subtitle}</p>}
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close dialog"
          >
            ×
          </button>
        </div>
        <div className={styles.body}>{children}</div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ModalTone;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const confirmClass = tone === 'danger' ? 'btn btn-danger' : 'btn btn-primary';
  return (
    <Modal
      open={open}
      title={title}
      tone={tone}
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className={confirmClass} onClick={onConfirm} disabled={busy}>
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className={styles.message}>{message}</div>
    </Modal>
  );
}

interface PromptDialogProps {
  open: boolean;
  title: string;
  subtitle?: string;
  label: string;
  placeholder?: string;
  initialValue?: string;
  required?: boolean;
  multiline?: boolean;
  inputType?: 'text' | 'number' | 'password';
  min?: string;
  max?: string;
  step?: string;
  minLength?: number;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ModalTone;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

export function PromptDialog({
  open,
  title,
  subtitle,
  label,
  placeholder,
  initialValue = '',
  required = true,
  multiline = false,
  inputType = 'text',
  min,
  max,
  step,
  minLength,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  onConfirm,
  onCancel,
}: PromptDialogProps) {
  const inputId = useId();
  const [value, setValue] = useState(initialValue);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setValidationError('');
    }
  }, [open, initialValue]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = inputType === 'password' ? value : value.trim();
    if (required && !trimmed) {
      setValidationError('This field is required.');
      return;
    }
    if (minLength && trimmed.length < minLength) {
      setValidationError(`Must be at least ${minLength} characters.`);
      return;
    }
    onConfirm(trimmed);
  }

  const confirmClass = tone === 'danger' ? 'btn btn-danger' : 'btn btn-primary';

  return (
    <Modal open={open} title={title} subtitle={subtitle} tone={tone} onClose={onCancel}>
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor={inputId}>{label}</label>
          {multiline ? (
            <textarea
              id={inputId}
              rows={3}
              value={value}
              placeholder={placeholder}
              onChange={(e) => {
                setValue(e.target.value);
                if (validationError) setValidationError('');
              }}
              autoFocus
            />
          ) : (
            <input
              id={inputId}
              type={inputType}
              value={value}
              placeholder={placeholder}
              min={min}
              max={max}
              step={step}
              onChange={(e) => {
                setValue(e.target.value);
                if (validationError) setValidationError('');
              }}
              autoFocus
            />
          )}
          {validationError && <span className="field-error">{validationError}</span>}
        </div>
        <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="submit" className={confirmClass}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
