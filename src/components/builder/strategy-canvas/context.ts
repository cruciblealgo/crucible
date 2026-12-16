'use client';

import { createContext, useContext } from 'react';
import type { CanvasNode, StrategyCanvasDocument } from './model';
import type { StrategyMutator } from './mutations';

export interface CanvasActions {
  mutate: StrategyMutator;
  select: (id: string | null, inspector?: boolean) => void;
  toggle: (id: string) => void;
  remove: (node: CanvasNode) => void;
  duplicate: (node: CanvasNode) => void;
  reorder: (node: CanvasNode, direction: -1 | 1) => void;
  addCondition: (node: CanvasNode) => void;
  patchCondition: (node: CanvasNode, patch: any) => void;
  moveBefore: (sourceId: string, targetId: string) => void;
  equalize: () => void;
}

export interface StrategyCanvasContextValue {
  strategy: any;
  document: StrategyCanvasDocument;
  actions: CanvasActions;
  draggingId: string | null;
  setDraggingId: (id: string | null) => void;
}

export const StrategyCanvasContext = createContext<StrategyCanvasContextValue | null>(null);

export function useStrategyCanvas(): StrategyCanvasContextValue {
  const value = useContext(StrategyCanvasContext);
  if (!value) throw new Error('Strategy canvas node is outside its provider.');
  return value;
}
