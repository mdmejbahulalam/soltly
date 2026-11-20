import { cn } from '@/lib/cn';

interface Props {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Accessible name; also pass visible text next to the switch where possible. */
  label: string;
  disabled?: boolean;
}

export function Switch({ checked, onCheckedChange, label, disabled }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-line transition-colors duration-150',
        // A larger invisible hit area, so the 24px track is still a 44px touch target.
        "after:absolute after:-inset-2.5 after:content-['']",
        'disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-st-approval' : 'bg-surface-2',
      )}
    >
      <span
        className={cn(
          'inline-block size-4 rounded-full bg-white shadow transition-transform duration-150',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </button>
  );
}
