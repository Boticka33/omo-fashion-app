import React from 'react';
import type { ProductStatus } from '../types';

export const STATUS_META: Record<
  ProductStatus,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  test: {
    label: 'Testování produktu',
    shortLabel: 'Test',
    badgeClass: 'badge-amber',
  },
  canceled: {
    label: 'Zamítnuto (Cancel)',
    shortLabel: 'Zamítnuto',
    badgeClass: 'badge-red',
  },
  waiting_for_assets: {
    label: 'Čeká na podklady',
    shortLabel: 'Podklady',
    badgeClass: 'badge-blue',
  },
  ready_for_listing: {
    label: 'Připraveno k listingu',
    shortLabel: 'Listing',
    badgeClass: 'badge-teal',
  },
  in_review: {
    label: 'Čeká na review',
    shortLabel: 'In Review',
    badgeClass: 'badge-violet',
  },
  changes_requested: {
    label: 'Požadovány úpravy',
    shortLabel: 'Úpravy',
    badgeClass: 'badge-orange',
  },
  approved: {
    label: 'Schváleno k publikaci',
    shortLabel: 'Schváleno',
    badgeClass: 'badge-emerald',
  },
  published: {
    label: 'Publikováno na Shopify',
    shortLabel: 'Shopify',
    badgeClass: 'badge-green',
  },
};

const PROCESS_STEPS = [
  { key: 'test', label: 'Test' },
  { key: 'assets', label: 'Podklady' },
  { key: 'listing', label: 'Listing' },
  { key: 'review', label: 'Review' },
  { key: 'shopify', label: 'Shopify' },
] as const;

function getStepIndex(status: ProductStatus): number {
  switch (status) {
    case 'test':
    case 'canceled':
      return 0;
    case 'waiting_for_assets':
      return 1;
    case 'ready_for_listing':
    case 'changes_requested':
      return 2;
    case 'in_review':
    case 'approved':
      return 3;
    case 'published':
      return 4;
  }
}

interface ProcessBadgeProps {
  status: ProductStatus;
  showStepper?: boolean;
}

export const ProcessBadge: React.FC<ProcessBadgeProps> = ({ status, showStepper = true }) => {
  const meta = STATUS_META[status] ?? {
    label: status,
    shortLabel: status,
    badgeClass: 'badge-gray',
  };
  const activeStep = getStepIndex(status);
  const isCanceled = status === 'canceled';

  return (
    <div className="process-badge-wrap">
      <span className={`status-badge ${meta.badgeClass}`}>{meta.label}</span>
      {showStepper && (
        <ol className="process-stepper" aria-label="Průběh procesu">
          {PROCESS_STEPS.map((step, idx) => {
            let stepState = 'upcoming';
            if (isCanceled && idx === 0) {
              stepState = 'rejected';
            } else if (!isCanceled) {
              if (status === 'published' || idx < activeStep) {
                stepState = 'done';
              } else if (idx === activeStep) {
                stepState = 'active';
              }
            }
            return (
              <li key={step.key} className={`process-step step-${stepState}`}>
                <span className="step-dot" aria-hidden="true" />
                <span className="step-label">{step.label}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};
