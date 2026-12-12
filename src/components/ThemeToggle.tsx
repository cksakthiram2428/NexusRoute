import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  className?: string;
  showLabels?: boolean;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  className = '',
  showLabels = false,
}) => {
  const { toggleTheme, isDark } = useTheme();

  return (
    <button
      onClick={toggleTheme}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`tag-transparent inline-flex items-center gap-2 px-2 py-1.5 text-[var(--ink)] hover:text-[var(--accent)] cursor-pointer transition-colors duration-200 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${className}`}
    >
      <span
        key={isDark ? 'moon' : 'sun'}
        className="icon-crossfade flex items-center justify-center w-5 h-5"
      >
        {isDark ? (
          <Moon className="w-4 h-4 text-[var(--accent)]" />
        ) : (
          <Sun className="w-4 h-4 text-[#121417]" />
        )}
      </span>

      {showLabels && (
        <span className="text-xs font-mono font-medium select-none">
          {isDark ? 'Basalt Dark' : 'Paper Light'}
        </span>
      )}
    </button>
  );
};
