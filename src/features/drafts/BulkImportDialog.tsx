import * as Dialog from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';

interface PlanRow {
  line: number;
  caption: string;
  channels: string[];
  media: string[];
  scheduledAt?: string;
  status: 'scheduled' | 'draft';
  errors: string[];
}

async function send(csv: string, dryRun: boolean): Promise<{ created: number; rows: PlanRow[] }> {
  const s = useSession.getState();
  const response = await fetch(`/api/bulk/posts${dryRun ? '?dryRun=1' : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/csv', 'X-User-Id': s.userId, 'X-User-Role': s.role },
    body: csv,
  });
  const body = (await response.json().catch(() => ({}))) as { message?: string; created?: number; rows?: PlanRow[] };
  if (!response.ok) throw new Error(body.message ?? 'The import failed.');
  return { created: body.created ?? 0, rows: body.rows ?? [] };
}

/** Import many posts from a CSV file. Media is matched by path inside the media folder. */
export function BulkImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setCsv('');
    setFileName('');
    setRows(null);
    setError('');
  };
  const good = rows?.filter((r) => r.errors.length === 0).length ?? 0;

  async function onFile(file: File) {
    reset();
    setBusy(true);
    try {
      const text = await file.text();
      setCsv(text);
      setFileName(file.name);
      setRows((await send(text, true)).rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    setBusy(true);
    try {
      const { created } = await send(csv, false);
      await queryClient.invalidateQueries({ queryKey: ['posts'] });
      toast({ title: `${created} ${created === 1 ? 'post' : 'posts'} created`, description: 'Rows with a date are scheduled. The rest are drafts.' });
      reset();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The import failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          reset();
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-card border border-line bg-surface shadow-float">
          <div className="flex items-start gap-3 border-b border-line p-4">
            <div className="mr-auto">
              <Dialog.Title className="text-base font-semibold">Bulk import from CSV</Dialog.Title>
              <Dialog.Description className="text-sm text-muted">
                Columns: <code>caption</code>, <code>channels</code>, <code>media</code> (path inside your media folder), <code>scheduled_at</code> (blank = draft).
                Separate several channels or files with <code>;</code>.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Close" className="rounded-ctl p-1 text-muted hover:bg-canvas">
                <X className="size-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={input}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                aria-label="Choose a CSV file"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onFile(f);
                  e.target.value = '';
                }}
              />
              <Button variant="secondary" onClick={() => input.current?.click()} disabled={busy}>
                <Upload className="size-4" aria-hidden="true" />
                {fileName ? 'Choose another file' : 'Choose CSV file'}
              </Button>
              <a href="/api/bulk/template" className="text-sm font-medium text-accent underline">
                Download template
              </a>
              {fileName && <span className="text-sm text-muted">{fileName}</span>}
            </div>

            {error && (
              <p role="alert" className="text-sm text-st-failed">
                {error}
              </p>
            )}

            {rows && (
              <div className="overflow-x-auto rounded-card border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="bg-canvas text-xs text-muted">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Caption</th>
                      <th className="px-3 py-2">Channels</th>
                      <th className="px-3 py-2">Files</th>
                      <th className="px-3 py-2">When</th>
                      <th className="px-3 py-2">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r) => (
                      <tr key={r.line} className="align-top">
                        <td className="px-3 py-2 text-muted">{r.line}</td>
                        <td className="max-w-56 truncate px-3 py-2">{r.caption.split('\n')[0] || '(no caption)'}</td>
                        <td className="px-3 py-2">{r.channels.length}</td>
                        <td className="px-3 py-2">{r.media.length}</td>
                        <td className="whitespace-nowrap px-3 py-2">{r.scheduledAt ? format(new Date(r.scheduledAt), 'MMM d, HH:mm') : 'Draft'}</td>
                        <td className="px-3 py-2">
                          {r.errors.length ? <span className="text-st-failed">{r.errors.join(' ')}</span> : <span className="text-st-published">Ready</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-line p-4">
            <span className="mr-auto text-xs text-muted">{rows ? `${good} of ${rows.length} rows ready. Rows with problems are skipped.` : ''}</span>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy || good === 0} onClick={() => void create()}>
              {busy ? 'Working…' : `Create ${good} ${good === 1 ? 'post' : 'posts'}`}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
