import React from 'react';

export interface FurnaceIconProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
  size?: number | string;
}

/**
 * Crucible Furnace Official Mark
 * Renders the official 3D molten fusion mark (obsidian shell for dark mode, vibrant orange for light mode)
 * with 100% transparent background, crisp anti-aliasing, and zero empty margins.
 */
export function FurnaceIcon({
  className = 'w-6 h-6',
  size,
  style,
  ...props
}: FurnaceIconProps) {
  const sizeStyle = size ? { width: size, height: size } : {};

  return (
    <div
      className={`relative shrink-0 flex items-center justify-center select-none ${className}`}
      style={{ ...sizeStyle, ...style }}
      {...props}
    >
      {/* Dark mode: Obsidian shell + incandescent glowing core */}
      <img
        src="/brand/furnace-molten-logo.png"
        alt="Crucible Furnace"
        width={256}
        height={256}
        className="hidden dark:block w-full h-full object-contain"
        loading="eager"
      />
      {/* Light mode: Vibrant orange shell + satin white curve */}
      <img
        src="/brand/furnace-molten-logo-light.png"
        alt="Crucible Furnace"
        width={256}
        height={256}
        className="block dark:hidden w-full h-full object-contain"
        loading="eager"
      />
    </div>
  );
}

export default FurnaceIcon;
