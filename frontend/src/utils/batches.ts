const cairoDate = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Africa/Cairo' });

export function canReleaseQuarantinedBatch(batch: { status: string; expiryDate?: string | null }) {
  return batch.status === 'quarantined' && (!batch.expiryDate || batch.expiryDate > cairoDate.format());
}
