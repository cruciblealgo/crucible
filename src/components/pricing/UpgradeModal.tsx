'use client';

import React from 'react';
import { InstitutionalPaywallModal } from '@/components/pricing/InstitutionalPaywallModal';

export interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPlan?: 'pro' | 'institutional';
  triggerContext?: string;
}

export function UpgradeModal({
  isOpen,
  onClose,
  initialPlan = 'pro',
  triggerContext,
}: UpgradeModalProps) {
  return (
    <InstitutionalPaywallModal
      isOpen={isOpen}
      onClose={onClose}
      initialPlan={initialPlan}
      triggerContext={triggerContext}
    />
  );
}

export default UpgradeModal;
