import styles from './StatusBadge.module.css';

interface Props {
  status: string;
}

const MAP: Record<string, { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral'; symbol: string }> = {
  in_stock: { label: 'In stock', tone: 'ok', symbol: '✓' },
  available: { label: 'Available', tone: 'ok', symbol: '✓' },
  completed: { label: 'Completed', tone: 'ok', symbol: '✓' },
  received: { label: 'Received', tone: 'ok', symbol: '✓' },
  dispensed: { label: 'Dispensed', tone: 'ok', symbol: '✓' },
  ready: { label: 'Ready', tone: 'ok', symbol: '●' },
  partially_received: { label: 'Partially received', tone: 'warn', symbol: '◐' },
  partially_dispensed: { label: 'Partially dispensed', tone: 'warn', symbol: '◐' },
  partially_refunded: { label: 'Partially refunded', tone: 'warn', symbol: '◐' },
  pending_review: { label: 'Pending review', tone: 'warn', symbol: '◷' },
  awaiting_stock: { label: 'Awaiting stock', tone: 'warn', symbol: '!' },
  awaiting_clarification: { label: 'Awaiting clarification', tone: 'warn', symbol: '?' },
  quarantined: { label: 'Quarantined (blocked)', tone: 'danger', symbol: '⊘' },
  recalled: { label: 'Recalled (blocked)', tone: 'danger', symbol: '⊘' },
  expired: { label: 'Expired (blocked)', tone: 'danger', symbol: '✕' },
  blocked_stock_only: { label: 'Blocked stock only', tone: 'danger', symbol: '⊘' },
  out_of_stock: { label: 'Out of stock', tone: 'danger', symbol: '✕' },
  voided: { label: 'Voided', tone: 'danger', symbol: '✕' },
  refunded: { label: 'Refunded', tone: 'neutral', symbol: '↺' },
  cancelled: { label: 'Cancelled', tone: 'neutral', symbol: '✕' },
  depleted: { label: 'Depleted', tone: 'neutral', symbol: '○' },
  inactive: { label: 'Inactive', tone: 'neutral', symbol: '○' },
  draft: { label: 'Draft', tone: 'neutral', symbol: '✎' },
  submitted: { label: 'Submitted', tone: 'warn', symbol: '→' },
};

export function StatusBadge({ status }: Props) {
  const info = MAP[status] ?? { label: status.replaceAll('_', ' '), tone: 'neutral', symbol: '•' };
  return (
    <span className={`${styles.badge} ${styles[info.tone]}`}>
      <span aria-hidden="true">{info.symbol}</span>
      <span>{info.label}</span>
    </span>
  );
}
