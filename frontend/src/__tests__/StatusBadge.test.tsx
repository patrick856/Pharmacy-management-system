import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '../components/StatusBadge';

describe('StatusBadge', () => {
  it('renders readable text alongside non-color indicator for quarantined stock', () => {
    render(<StatusBadge status="quarantined" />);
    expect(screen.getByText('Quarantined (blocked)')).toBeInTheDocument();
  });

  it('renders in-stock state clearly', () => {
    render(<StatusBadge status="in_stock" />);
    expect(screen.getByText('In stock')).toBeInTheDocument();
  });
});
