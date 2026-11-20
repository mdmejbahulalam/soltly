import { Upload } from 'lucide-react';
import { useId, useState, type DragEvent } from 'react';
import { cn } from '@/lib/cn';

interface Props {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  /** Where files will land, shown in the hint. */
  folderLabel: string;
}

export function UploadDropzone({ onFiles, disabled = false, folderLabel }: Props) {
  const inputId = useId();
  const [over, setOver] = useState(false);

  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    if (!disabled) onFiles([...event.dataTransfer.files]);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cn(
        'flex items-center justify-center gap-3 rounded-card border border-dashed border-line px-4 py-4 text-sm text-muted transition-colors',
        over && 'border-accent bg-accent-soft text-accent',
        disabled && 'opacity-60',
      )}
    >
      <Upload className="size-5 shrink-0" aria-hidden="true" />
      <p>
        Drop images or video here, or{' '}
        <label
          htmlFor={inputId}
          className={cn('font-medium text-accent underline', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}
        >
          browse
        </label>
        <span className="hidden sm:inline"> · saved to {folderLabel}</span>
      </p>
      <input
        id={inputId}
        type="file"
        accept="image/*,video/*"
        multiple
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) onFiles([...e.target.files]);
          e.target.value = '';
        }}
      />
    </div>
  );
}
