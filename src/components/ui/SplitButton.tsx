import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { Button } from './Button';

export interface SplitButtonItem {
  label: string;
  Icon?: LucideIcon;
  onSelect: () => void;
}

interface Props {
  label: string;
  onClick: () => void;
  items: SplitButtonItem[];
  disabled?: boolean;
  menuLabel?: string;
}

/** A primary action with a menu of related actions beside it. */
export function SplitButton({ label, onClick, items, disabled, menuLabel = 'More options' }: Props) {
  return (
    <div className="inline-flex">
      <Button variant="primary" className="rounded-r-none" onClick={onClick} disabled={disabled}>
        {label}
      </Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            variant="primary"
            size="icon"
            className="w-9 rounded-l-none border-l border-accent-ink/25"
            aria-label={menuLabel}
            disabled={disabled}
          >
            <ChevronDown className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-[70] min-w-48 rounded-card border border-line bg-surface p-1 shadow-float"
          >
            {items.map(({ label: itemLabel, Icon, onSelect }) => (
              <DropdownMenu.Item
                key={itemLabel}
                onSelect={onSelect}
                className="flex h-9 cursor-pointer items-center gap-2 rounded-ctl px-2.5 text-sm outline-none data-[highlighted]:bg-surface-2"
              >
                {Icon && <Icon className="size-4 text-muted" aria-hidden="true" />}
                {itemLabel}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
