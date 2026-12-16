'use client';

import { useTheme } from 'next-themes';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';

const emptySubscribe = () => () => {};

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  if (!mounted) return <div className="w-8 h-8" />;

  const isSystem = theme === 'system' || !theme;
  const effectiveDark = (resolvedTheme || theme) === 'dark';

  const handleCycleTheme = () => {
    const deviceIsDark = (resolvedTheme || theme) === 'dark';
    if (isSystem) {
      setTheme(deviceIsDark ? 'light' : 'dark');
    } else if (theme === 'light') {
      setTheme(deviceIsDark ? 'dark' : 'system');
    } else {
      setTheme(deviceIsDark ? 'system' : 'light');
    }
  };

  const titleText = isSystem
    ? `Theme: System (${effectiveDark ? 'Dark' : 'Light'}). Click to switch, right-click to reset.`
    : theme === 'dark'
    ? 'Theme: Dark. Click to switch, right-click for System.'
    : 'Theme: Light. Click to switch, right-click for System.';

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
      onClick={handleCycleTheme}
      onContextMenu={(e) => {
        e.preventDefault();
        setTheme('system');
      }}
      title={titleText}
      aria-label={titleText}
      className="relative w-8 h-8 rounded-lg border border-transparent hover:border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-[color,background-color,border-color] duration-150 cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--qp-text-muted)]"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={isSystem ? 'system' : effectiveDark ? 'dark' : 'light'}
          initial={{ opacity: 0, scale: 0.75, rotate: -20 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.75, rotate: 20 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.7 }}
          className="flex items-center justify-center"
        >
          {isSystem ? (
            <Monitor className="w-4 h-4" strokeWidth={1.75} />
          ) : effectiveDark ? (
            <Moon className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <Sun className="w-4 h-4" strokeWidth={1.75} />
          )}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
