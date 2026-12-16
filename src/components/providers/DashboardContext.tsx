'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useApp } from '@/context/AppContext';
import BrokerAffiliateModal from '@/components/monetization/BrokerAffiliateModal';
import PrivateTerminalDrawer from '@/components/monetization/PrivateTerminalDrawer';

type Mode = 'simple' | 'pro';

interface DashboardContextType {
  mode: Mode;
  toggleMode: () => void;
  paperBalance: number;
  resetPaperBalance: () => void;
  updatePaperBalance: (amount: number) => void;
  isBrokerModalOpen: boolean;
  openBrokerModal: () => void;
  closeBrokerModal: () => void;
  isPrivateTerminalOpen: boolean;
  openPrivateTerminal: () => void;
  closePrivateTerminal: () => void;
}

const INITIAL_BALANCE = 1000000; // ₹10,00,000
const STORAGE_KEY_BALANCE = 'qp-paper-balance';

const DashboardContext = createContext<DashboardContextType | undefined>(undefined);

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const { isProMode, toggleProMode } = useApp();
  const mode: Mode = isProMode ? 'pro' : 'simple';

  const [paperBalance, setPaperBalance] = useState<number>(INITIAL_BALANCE);
  const [mounted, setMounted] = useState(false);

  // Monetization Modals state
  const [isBrokerModalOpen, setIsBrokerModalOpen] = useState(false);
  const [isPrivateTerminalOpen, setIsPrivateTerminalOpen] = useState(false);

  // Hydrate balance from localStorage on mount
  useEffect(() => {
    const storedBalance = localStorage.getItem(STORAGE_KEY_BALANCE);
    if (storedBalance) {
      const parsed = parseFloat(storedBalance);
      if (!isNaN(parsed) && parsed >= 0) {
        setPaperBalance(parsed);
      }
    }
    setMounted(true);
  }, []);

  // Persist balance changes
  useEffect(() => {
    if (mounted) {
      localStorage.setItem(STORAGE_KEY_BALANCE, String(paperBalance));
    }
  }, [paperBalance, mounted]);

  const toggleMode = useCallback(() => {
    toggleProMode();
  }, [toggleProMode]);

  const resetPaperBalance = useCallback(() => {
    setPaperBalance(INITIAL_BALANCE);
  }, []);

  const updatePaperBalance = useCallback((amount: number) => {
    setPaperBalance(prev => Math.max(0, prev + amount));
  }, []);

  const openBrokerModal = useCallback(() => {
    setIsBrokerModalOpen(true);
  }, []);

  const closeBrokerModal = useCallback(() => {
    setIsBrokerModalOpen(false);
  }, []);

  const openPrivateTerminal = useCallback(() => {
    setIsPrivateTerminalOpen(true);
  }, []);

  const closePrivateTerminal = useCallback(() => {
    setIsPrivateTerminalOpen(false);
  }, []);

  return (
    <DashboardContext.Provider
      value={{
        mode,
        toggleMode,
        paperBalance,
        resetPaperBalance,
        updatePaperBalance,
        isBrokerModalOpen,
        openBrokerModal,
        closeBrokerModal,
        isPrivateTerminalOpen,
        openPrivateTerminal,
        closePrivateTerminal,
      }}
    >
      {children}
      {/* Global Monetization Components */}
      <BrokerAffiliateModal
        isOpen={isBrokerModalOpen}
        onClose={closeBrokerModal}
        onOpenPrivateTerminal={openPrivateTerminal}
      />
      <PrivateTerminalDrawer
        isOpen={isPrivateTerminalOpen}
        onClose={closePrivateTerminal}
      />
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error('useDashboard must be used within a DashboardProvider');
  }
  return context;
}


