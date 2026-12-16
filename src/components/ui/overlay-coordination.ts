export const OVERLAY_OPEN_EVENT = 'crucible:overlay-open';
export const OVERLAY_CLOSE_EVENT = 'crucible:overlay-close';

export type OverlayKind = 'cookie-consent' | 'product-tour' | 'support-chat';

export interface OverlayDetail {
  kind: OverlayKind;
  open: boolean;
}

export function emitOverlayState(kind: OverlayKind, open: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OverlayDetail>(open ? OVERLAY_OPEN_EVENT : OVERLAY_CLOSE_EVENT, {
    detail: { kind, open },
  }));
}
