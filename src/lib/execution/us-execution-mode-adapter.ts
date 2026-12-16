/**
 * src/lib/execution/us-execution-mode-adapter.ts
 *
 * Broker-neutral US execution boundary used by API routes.
 *
 * The adapter keeps PAPER and LIVE on the same transactional async engine
 * while making the selected broker and execution mode explicit. It is kept in
 * its own module so the broker registry never has to import the async engine
 * (which would create an import cycle).
 */

import {
  executeUsAsyncRebalance,
  type AsyncRebalanceInput,
  type AsyncRebalanceOutput,
} from './us-async-rebalancer';
import type { UsExecutableBrokerId } from './us-broker-adapter';

export type UsExecutionMode = 'PAPER' | 'LIVE';

export class UsExecutionModeAdapter {
  constructor(
    readonly mode: UsExecutionMode = 'PAPER',
    readonly broker: UsExecutableBrokerId = 'ALPACA',
  ) {}

  async executeRebalance(
    input: Omit<AsyncRebalanceInput, 'mode' | 'broker'>,
  ): Promise<AsyncRebalanceOutput> {
    return executeUsAsyncRebalance({ ...input, mode: this.mode, broker: this.broker });
  }
}
