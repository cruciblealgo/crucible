import assert from 'node:assert/strict';
import { emitOverlayState, OVERLAY_OPEN_EVENT, OVERLAY_CLOSE_EVENT } from '../src/components/ui/overlay-coordination';
import { dialogSizeClasses } from '../src/components/ui/dialog';

const windowListeners = new Map<string, (event: Event) => void>();
const dispatched: Array<{ type: string; kind?: string; open?: boolean }> = [];

(globalThis as any).window = {
  dispatchEvent(event: Event) {
    const custom = event as CustomEvent<{ kind: string; open: boolean }>;
    dispatched.push({ type: event.type, kind: custom.detail.kind, open: custom.detail.open });
    return true;
  },
};

(globalThis as any).CustomEvent = class CustomEvent<T> extends Event {
  constructor(type: string, init?: CustomEventInit<T>) { super(type, init); this.detail = init?.detail as T; }
  detail: T;
};

emitOverlayState('cookie-consent', true);
emitOverlayState('product-tour', true);
emitOverlayState('cookie-consent', false);

assert.deepEqual(dispatched, [
  { type: OVERLAY_OPEN_EVENT, kind: 'cookie-consent', open: true },
  { type: OVERLAY_OPEN_EVENT, kind: 'product-tour', open: true },
  { type: OVERLAY_CLOSE_EVENT, kind: 'cookie-consent', open: false },
]);
assert.equal(dialogSizeClasses.sm, 'max-w-md');
assert.equal(dialogSizeClasses.full, 'max-w-[calc(100vw-2rem)]');
console.log('PASS: overlay coordination events and dialog sizing contracts');
