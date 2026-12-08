import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import styles from '../../pages/Reports.module.css';
import pageStyles from '../../styles/PageUI.module.css';
import { formatCairoTime } from '../../utils/formatters';

export type KpiTone = 'primary' | 'success' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE_CLASS: Record<KpiTone, string> = {
  primary: styles.kpiPrimary,
  success: styles.kpiSuccess,
  warn: styles.kpiWarn,
  danger: styles.kpiDanger,
  info: styles.kpiInfo,
  neutral: styles.kpiNeutral,
};

export function ReportHeader({
  backTo,
  backLabel,
  title,
  subtitle,
  generatedAt,
  currencyCode,
  actions,
}: {
  backTo?: string;
  backLabel?: string;
  title: string;
  subtitle?: string;
  generatedAt?: string | null;
  currencyCode?: string | null;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <div className={styles.headerMain}>
        {backTo && backLabel && (
          <Link className={`${styles.backLink} ${styles.noPrint}`} to={backTo}>
            <span aria-hidden="true">←</span>
            <span>{backLabel}</span>
          </Link>
        )}
        <h1 className={styles.title}>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        {(generatedAt || currencyCode) && (
          <div className={styles.headerMeta}>
            {generatedAt && (
              <span className={styles.metaPill}>
                Generated {formatCairoTime(generatedAt)}
              </span>
            )}
            {currencyCode && (
              <span className={`${styles.metaPill} ${styles.metaPillStrong}`}>
                Currency: {currencyCode}
              </span>
            )}
          </div>
        )}
      </div>
      {actions && <div className={`row-actions ${styles.noPrint}`}>{actions}</div>}
    </header>
  );
}

export function KpiCard({
  id,
  label,
  value,
  hint,
  tone = 'primary',
}: {
  id?: string;
  label: string;
  value: string | number;
  hint?: string;
  tone?: KpiTone;
}) {
  return (
    <div id={id} className={`${styles.kpiCard} ${TONE_CLASS[tone]}`}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>{value}</span>
      {hint && <span className={styles.kpiHint}>{hint}</span>}
    </div>
  );
}

export interface SegmentItem {
  key: string;
  label: string;
  value: number;
  displayValue: string;
  color: string;
  to?: string;
}

export function SegmentedBar({
  title,
  segments,
  emptyMessage = 'No breakdown data available for this selection.',
}: {
  title: string;
  segments: SegmentItem[];
  emptyMessage?: string;
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  return (
    <section className={styles.sectionCard}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>{title}</h2>
      </div>
      {total <= 0 ? (
        <EmptyState title="Nothing to break down" body={emptyMessage} />
      ) : (
        <>
          <div className={styles.segmentTrack} role="img" aria-label={title}>
            {segments.map((seg) => {
              const pct = (Math.max(0, seg.value) / total) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={seg.key}
                  className={styles.segmentFill}
                  style={{ width: `${pct}%`, backgroundColor: seg.color }}
                  title={`${seg.label}: ${seg.displayValue} (${pct.toFixed(1)}%)`}
                />
              );
            })}
          </div>
          <div className={styles.legendList}>
            {segments.map((seg) => {
              const pct = (Math.max(0, seg.value) / total) * 100;
                const content = (
                  <>
                    <span className={styles.legendSwatch} style={{ backgroundColor: seg.color }} aria-hidden="true" />
                    <span>{seg.label}:</span>
                    <span className={styles.legendValue}>{seg.displayValue}</span>
                    <span className={styles.tableSub}>({pct.toFixed(0)}%)</span>
                  </>
              );
                return seg.to
                  ? <Link key={seg.key} to={seg.to} className={`${styles.legendItem} ${pageStyles.metricLink}`}>{content}</Link>
                  : <div key={seg.key} className={styles.legendItem}>{content}</div>;
            })}
          </div>
        </>
      )}
    </section>
  );
}

export function EmptyState({
  title,
  body,
  symbol = '✓',
}: {
  title: string;
  body: string;
  symbol?: string;
}) {
  return (
    <div className={styles.emptyState}>
      <span className={styles.emptyIcon} aria-hidden="true">{symbol}</span>
      <p className={styles.emptyTitle}>{title}</p>
      <p className={styles.emptyBody}>{body}</p>
    </div>
  );
}

export function ReportLoadingSkeleton() {
  return (
    <div className={styles.page} aria-busy="true" aria-label="Loading report">
      <div className={styles.kpiGrid}>
        <div className={styles.skeletonCard} />
        <div className={styles.skeletonCard} />
        <div className={styles.skeletonCard} />
        <div className={styles.skeletonCard} />
      </div>
      <div className={styles.skeletonTable} />
    </div>
  );
}
