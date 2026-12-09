import type { MouseEventHandler, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import styles from '../styles/PageUI.module.css';

export type Tone = 'primary' | 'success' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE_CLASS: Record<Tone, string> = {
  primary: styles.tonePrimary,
  success: styles.toneSuccess,
  warn: styles.toneWarn,
  danger: styles.toneDanger,
  info: styles.toneInfo,
  neutral: styles.toneNeutral,
};

export function PageHeader({
  backTo,
  backLabel,
  eyebrow,
  title,
  subtitle,
  meta,
  actions,
}: {
  backTo?: string;
  backLabel?: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <div className={styles.headerMain}>
        {backTo && backLabel && (
          <Link className={`${styles.backLink} no-print`} to={backTo}>
            <span aria-hidden="true">←</span>
            <span>{backLabel}</span>
          </Link>
        )}
        {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}
        <h1 className={styles.title}>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        {meta && <div className={styles.headerMeta}>{meta}</div>}
      </div>
      {actions && <div className="row-actions no-print">{actions}</div>}
    </header>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'primary',
  to,
  onClick,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: Tone;
  to?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
}) {
  const className = `${styles.kpiCard} ${TONE_CLASS[tone]}`;
  const content = (
    <>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>{value}</span>
      {hint && <span className={styles.kpiHint}>{hint}</span>}
    </>
  );

  const interactiveClass = `${className} ${styles.metricLink}`;
  if (to) return <Link to={to} className={interactiveClass}>{content}</Link>;
  if (onClick) {
    return <button type="button" className={interactiveClass} onClick={onClick}>{content}</button>;
  }
  return <div className={className}>{content}</div>;
}

export function SectionCard({
  title,
  count,
  countTone,
  actions,
  children,
  className = '',
}: {
  title?: string;
  count?: number;
  countTone?: 'warn' | 'danger' | 'ok';
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const chipToneClass =
    countTone === 'warn'
      ? styles.countChipWarn
      : countTone === 'danger'
        ? styles.countChipDanger
        : countTone === 'ok'
          ? styles.countChipOk
          : '';

  return (
    <section className={`${styles.sectionCard} ${className}`}>
      {(title || actions) && (
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            {title && <h2 className={styles.sectionTitle}>{title}</h2>}
            {typeof count === 'number' && (
              <span className={`${styles.countChip} ${chipToneClass}`}>{count}</span>
            )}
          </div>
          {actions && <div className="row-actions no-print">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({
  title,
  body,
  symbol = '✓',
  action,
}: {
  title: string;
  body: string;
  symbol?: string;
  action?: ReactNode;
}) {
  return (
    <div className={styles.emptyState}>
      <span className={styles.emptyIcon} aria-hidden="true">{symbol}</span>
      <p className={styles.emptyTitle}>{title}</p>
      <p className={styles.emptyBody}>{body}</p>
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className={styles.page} aria-busy="true" aria-label="Loading">
      {cards > 0 && (
        <div className={styles.kpiGrid}>
          {Array.from({ length: cards }).map((_, i) => (
            <div key={i} className={styles.skeletonCard} />
          ))}
        </div>
      )}
      <div className={styles.skeletonTable} />
    </div>
  );
}
