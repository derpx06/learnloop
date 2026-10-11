'use client';

/**
 * `/whiteboards/[id]` — an open whiteboard: it belongs to no course, starts empty, and is titled after its first
 * discussion (the learner can rename it). Everything on it, and the chat with the whiteboard agent, is saved for
 * the signed-in account, so opening the board again carries on exactly where it was left.
 */
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

import { VOICE_SLOT_ID } from '@/components/whiteboard/voice-agent';
import { useAccountKey } from '@/lib/hooks/use-account-key';
import { useI18n } from '@/lib/hooks/use-i18n';
import {
  listSavedBoards,
  renameSavedBoard,
  SAVED_BOARDS_EVENT,
} from '@/lib/whiteboard/saved-boards';

// tldraw needs the browser: no server render.
const Sketchpad = dynamic(() => import('@/components/whiteboard/sketchpad'), { ssr: false });

const VALID_ID = /^wb-[a-z0-9]{6,32}$/;

export default function OpenWhiteboardPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const accountKey = useAccountKey();
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    if (!accountKey) return;
    const read = () =>
      setTitle(listSavedBoards(accountKey).find((b) => b.stageId === id)?.name ?? '');
    read();
    window.addEventListener(SAVED_BOARDS_EVENT, read);
    return () => window.removeEventListener(SAVED_BOARDS_EVENT, read);
  }, [accountKey, id]);

  if (!VALID_ID.test(id)) {
    return (
      <div className="flex h-[100dvh] items-center justify-center text-sm text-muted-foreground">
        {t('study.notFound')}
      </div>
    );
  }

  const save = (value: string) => {
    const next = value.trim();
    if (accountKey && next) renameSavedBoard(accountKey, id, next);
    setDraft(null);
  };

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-white dark:bg-slate-950">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-slate-200 px-3 dark:border-slate-800">
        <Link
          href="/whiteboards"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-800"
        >
          <ArrowLeft className="size-4" />
          <span className="hidden sm:inline">{t('sidebar.whiteboardsTitle')}</span>
        </Link>
        <input
          value={draft ?? title}
          placeholder={t('sidebar.whiteboardUntitled')}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => draft !== null && save(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setDraft(null);
          }}
          maxLength={80}
          aria-label={t('sidebar.whiteboardRename')}
          className="min-w-0 flex-1 rounded-md bg-transparent px-2 py-1 text-sm font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-muted-foreground focus:bg-slate-100 dark:text-slate-100 dark:focus:bg-slate-800"
        />
        <div id={VOICE_SLOT_ID} className="shrink-0" />
      </header>
      <div className="min-h-0 flex-1">
        <Sketchpad
          stageId={id}
          open
          needsTitle={!title}
          onTitle={(next) => accountKey && renameSavedBoard(accountKey, id, next)}
        />
      </div>
    </div>
  );
}
