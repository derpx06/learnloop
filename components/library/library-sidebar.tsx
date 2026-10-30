'use client';

import { HardDrive, Library, Plus } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';
import { formatBytes, useStorageUsage } from '@/lib/hooks/use-storage-usage';
import type { FolderRecord } from '@/lib/types/folder';

const FOLDER_COLORS = ['oklch(0.62 0.15 30)', 'oklch(0.62 0.15 250)', 'oklch(0.62 0.15 140)'];

function Row({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? 'true' : undefined}
      className="flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] transition-colors hover:bg-[var(--ll-select)]"
      style={{
        background: selected ? 'var(--ll-select)' : 'transparent',
        fontWeight: selected ? 600 : 400,
      }}
    >
      {children}
    </button>
  );
}

export function LibrarySidebar({
  total,
  folders,
  courseCountByFolder,
  currentFolderId,
  onSelectFolder,
  onNewFolder,
}: {
  total: number;
  folders: FolderRecord[];
  courseCountByFolder: Map<string, number>;
  currentFolderId: string | undefined;
  onSelectFolder: (id: string | undefined) => void;
  onNewFolder: () => void;
}) {
  const { t } = useI18n();
  const { used, quota } = useStorageUsage();
  const pct = used !== null && quota ? Math.min(100, Math.max(1, (used / quota) * 100)) : 0;

  return (
    <aside
      className="hidden w-[236px] shrink-0 flex-col gap-1 border-r p-2.5 lg:flex"
      style={{ background: 'var(--ll-bg)', borderColor: 'var(--ll-rule-soft)' }}
      aria-label={t('library.title')}
    >
      <div className="flex h-10 items-center px-2.5 text-base font-bold">{t('library.title')}</div>
      <Row selected={currentFolderId === undefined} onClick={() => onSelectFolder(undefined)}>
        <Library
          className="size-[15px]"
          style={{ color: currentFolderId === undefined ? 'var(--ll-accent-ink)' : 'var(--ll-ink-2)' }}
        />
        <span className="flex-1">{t('library.allCourses')}</span>
        <span className="text-[11px]" style={{ color: 'var(--ll-ink-2)' }}>
          {total}
        </span>
      </Row>

      <div
        className="flex items-center justify-between px-2.5 pb-1.5 pt-5 text-[11px] font-semibold"
        style={{ color: 'var(--ll-ink-2)' }}
      >
        <span>{t('library.folders')}</span>
        <button
          type="button"
          onClick={onNewFolder}
          aria-label={t('classroom.newFolderTitle')}
          title={t('classroom.newFolderTitle')}
          className="rounded p-0.5 hover:bg-[var(--ll-select)]"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
        {folders.map((f, i) => (
          <Row key={f.id} selected={currentFolderId === f.id} onClick={() => onSelectFolder(f.id)}>
            <span
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ background: FOLDER_COLORS[i % FOLDER_COLORS.length] }}
            />
            <span className="flex-1 truncate">{f.name}</span>
            <span className="text-[11px]" style={{ color: 'var(--ll-ink-2)' }}>
              {courseCountByFolder.get(f.id) ?? 0}
            </span>
          </Row>
        ))}
      </div>

      <div className="flex-1" />
      <div
        className="flex flex-col gap-2 rounded-xl p-3.5"
        style={{ background: 'var(--ll-surface)' }}
      >
        <div className="flex items-center justify-between text-[13px]">
          <span className="flex items-center gap-1.5 font-semibold">
            <HardDrive className="size-3.5" />
            {t('library.storage')}
          </span>
          <span style={{ color: 'var(--ll-ink-2)' }}>
            {used === null ? '—' : formatBytes(used)}
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full"
          style={{ background: 'var(--ll-raised)' }}
        >
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--ll-accent)' }} />
        </div>
        <div className="text-[11px]" style={{ color: 'var(--ll-ink-2)' }}>
          {t('library.onThisDevice')}
        </div>
      </div>
    </aside>
  );
}
