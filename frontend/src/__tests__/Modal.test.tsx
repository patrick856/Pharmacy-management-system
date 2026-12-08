import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, Modal, PromptDialog } from '../components/Modal';

describe('Custom Website Modals', () => {
  it('renders ConfirmDialog and fires onConfirm / onCancel without browser popups', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        open
        tone="danger"
        title="Deactivate Product"
        confirmLabel="Deactivate"
        message="Confirm deactivation?"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Deactivate Product')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('validates required input and minimum length in PromptDialog', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <PromptDialog
        open
        title="Reset Password"
        label="New password *"
        inputType="password"
        minLength={8}
        confirmLabel="Save Password"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save Password' }));
    expect(screen.getByText('This field is required.')).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('New password *'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Password' }));
    expect(screen.getByText('Must be at least 8 characters.')).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('New password *'), { target: { value: 'ValidPass123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Password' }));
    expect(onConfirm).toHaveBeenCalledWith('ValidPass123');
  });

  it('closes Modal on Escape key', () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Edit Supplier" onClose={onClose}>
        <p>Form fields</p>
      </Modal>,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
