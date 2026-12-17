'use client';

import { createContext, useContext } from 'react';
import type { DragEvent } from 'react';
import type { PrototypeNode, PrototypeTree } from './model';

export interface PrototypeActions {
  patch: (id: string, patch: Partial<PrototypeNode>) => void;
  patchAndCommit: (id: string, patch: Partial<PrototypeNode>) => void;
  commit: () => void;
  toggle: (id: string) => void;
  insert: (id: string, kind: 'condition' | 'asset' | 'weight') => void;
  remove: (id: string) => void;
  duplicate: (id: string) => void;
  equalize: (id: string) => void;
  dragStart: (event: DragEvent<HTMLButtonElement>, id: string) => void;
  dragEnd: () => void;
  dropBefore: (id: string) => void;
  draggingId: string | null;
  select: (id: string, showInspector?: boolean) => void;
}

export const PrototypeContext = createContext<{ tree: PrototypeTree; actions: PrototypeActions } | null>(null);

export function usePrototype() {
  const value = useContext(PrototypeContext);
  if (!value) throw new Error('Prototype node must be rendered inside PrototypeContext.');
  return value;
}
