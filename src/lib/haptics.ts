'use client';

/**
 * Apple-Grade Web Haptics Engine for Crucible Algo
 * Provides nuanced, physical vibration patterns for mobile touch devices
 * mirroring iOS Taptic Engine feedback.
 */

export type HapticFeedbackType =
  | 'selection' // 8ms - Tab switch, filter chip, segmented control
  | 'light'     // 12ms - Subtle tap, card click, accordion toggle
  | 'medium'    // 22ms - Button click, drawer/modal open, dropdown
  | 'heavy'     // 35ms - Primary CTA, deploy strategy, execute order
  | 'success'   // [15, 50, 25] - Apple Pay style double-tap (backtest/deploy complete)
  | 'warning'   // [20, 40, 20] - Risk alert, margin warning
  | 'error';    // [35, 60, 35] - Validation failure, execution error

const HAPTIC_PATTERNS: Record<HapticFeedbackType, number | number[]> = {
  selection: 8,
  light: 12,
  medium: 22,
  heavy: 35,
  success: [15, 50, 25],
  warning: [20, 40, 20],
  error: [35, 60, 35],
};

/**
 * Triggers a calibrated haptic feedback pattern on mobile devices.
 * Safely no-ops in SSR, desktop environments, or browsers without Vibration API.
 */
export function triggerHaptic(type: HapticFeedbackType = 'light'): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  try {
    if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
      const pattern = HAPTIC_PATTERNS[type] ?? 12;
      return navigator.vibrate(pattern);
    }
  } catch {
    // Silently fall through on strict sandbox/permission restrictions
  }

  return false;
}

/**
 * Higher-order utility for wrapping onClick handlers with haptic feedback.
 */
export function withHaptic<T extends (...args: any[]) => any>(
  fn: T | undefined,
  type: HapticFeedbackType = 'light'
): (...args: Parameters<T>) => ReturnType<T> | void {
  return (...args: Parameters<T>) => {
    triggerHaptic(type);
    return fn?.(...args);
  };
}

export default triggerHaptic;
