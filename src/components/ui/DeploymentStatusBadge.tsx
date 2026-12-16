'use client';

import React from 'react';
import {
  CheckCircle2,
  PauseCircle,
  XCircle,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  Clock,
  Play,
} from 'lucide-react';

export type DeploymentStatus = 
  | 'PENDING' 
  | 'INITIALIZING'
  | 'QUEUED'
  | 'ACTIVE' 
  | 'RUNNING'
  | 'PAUSED' 
  | 'STOPPED' 
  | 'ERROR' 
  | 'FAILED'
  | 'COMPLETED';

export interface DeploymentStatusBadgeProps {
  status: DeploymentStatus | string;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
}

interface StatusConfigItem {
  label: string;
  icon: React.ReactNode;
  bgColor: string;
  textColor: string;
  borderColor: string;
  pulse?: boolean;
}

const statusConfig: Record<string, StatusConfigItem> = {
  PENDING: {
    label: 'PENDING',
    icon: <Loader2 className="w-3 h-3 animate-spin" />,
    bgColor: 'bg-zinc-800/50',
    textColor: 'text-[var(--qp-text)]',
    borderColor: 'border-[var(--qp-border)]',
  },
  INITIALIZING: {
    label: 'INITIALIZING',
    icon: <Loader2 className="w-3 h-3 animate-spin" />,
    bgColor: 'bg-zinc-800/50',
    textColor: 'text-sky-400',
    borderColor: 'border-sky-500/30',
  },
  QUEUED: {
    label: 'QUEUED',
    icon: <Clock className="w-3 h-3" />,
    bgColor: 'bg-indigo-500/10',
    textColor: 'text-indigo-400',
    borderColor: 'border-indigo-500/30',
  },
  ACTIVE: {
    label: 'ACTIVE',
    icon: <CheckCircle2 className="w-3 h-3" />,
    bgColor: 'bg-qp-emerald/10',
    textColor: 'text-qp-emerald',
    borderColor: 'border-qp-emerald/30',
    pulse: true,
  },
  RUNNING: {
    label: 'RUNNING',
    icon: <CheckCircle2 className="w-3 h-3" />,
    bgColor: 'bg-qp-emerald/10',
    textColor: 'text-qp-emerald',
    borderColor: 'border-qp-emerald/30',
    pulse: true,
  },
  PAUSED: {
    label: 'PAUSED',
    icon: <PauseCircle className="w-3 h-3" />,
    bgColor: 'bg-qp-amber/10',
    textColor: 'text-qp-amber',
    borderColor: 'border-qp-amber/30',
  },
  STOPPED: {
    label: 'STOPPED',
    icon: <XCircle className="w-3 h-3" />,
    bgColor: 'bg-qp-rose/10',
    textColor: 'text-qp-rose',
    borderColor: 'border-qp-rose/30',
  },
  ERROR: {
    label: 'ERROR',
    icon: <AlertTriangle className="w-3 h-3" />,
    bgColor: 'bg-qp-red/10',
    textColor: 'text-qp-red',
    borderColor: 'border-qp-red/30',
  },
  FAILED: {
    label: 'FAILED',
    icon: <AlertTriangle className="w-3 h-3" />,
    bgColor: 'bg-qp-red/10',
    textColor: 'text-qp-red',
    borderColor: 'border-qp-red/30',
  },
  COMPLETED: {
    label: 'COMPLETED',
    icon: <ShieldCheck className="w-3 h-3" />,
    bgColor: 'bg-qp-blue/10',
    textColor: 'text-qp-blue',
    borderColor: 'border-qp-blue/30',
  },
};

const sizeClasses = {
  sm: 'px-2 py-0.5 text-[10px] gap-1',
  md: 'px-2.5 py-1 text-xs gap-1.5',
  lg: 'px-3 py-1.5 text-sm gap-2',
};

export function DeploymentStatusBadge({
  status,
  size = 'md',
  showLabel = true,
  className = '',
}: DeploymentStatusBadgeProps) {
  const normalizedStatus = (status || 'PENDING').toUpperCase();
  const config = statusConfig[normalizedStatus] || statusConfig.PENDING;
  const baseClasses = `inline-flex items-center font-sans font-semibold rounded-full border ${sizeClasses[size]} ${config.bgColor} ${config.textColor} ${config.borderColor}`;

  return (
    <span className={`${baseClasses} ${className}`}>
      {config.pulse && (
        <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
      )}
      {config.icon}
      {showLabel && <span>{config.label}</span>}
    </span>
  );
}

export default DeploymentStatusBadge;
