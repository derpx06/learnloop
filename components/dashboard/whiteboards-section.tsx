'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { PencilRuler, Plus, X } from 'lucide-react';

import { useAccountKey } from '@/lib/hooks/use-account-key';
import { useI18n } from '@/lib/hooks/use-i18n';
import {
  SAVED_BOARDS_EVENT,
  boardHref,
  createOpenBoard,
  isOpenBoard,
  listSavedBoards,
  removeSavedBoard,
  type SavedBoard,
} from '@/lib/whiteboard/saved-boards';
import type { StageListItem } from '@/lib/utils/stage-storage';

/**
 * The account's whiteboards as a grid of cards, the body of the Whiteboards tab. Each board is saved per
 * course (the drawing and the chat with the whiteboard agent), so a card carries on exactly where the learner
 * stopped. The first card starts a new, empty whiteboard (like a new chat): it belongs to no course and is titled
 * after its first discussion.
 */
export function WhiteboardsGrid({
  classrooms,
  formatDate,
}: {
  classrooms: StageListItem[];
  formatDate: (ts: number) => string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const accountKey = useAccountKey();
  const [boards, setBoards] = useState<SavedBoard[] | null>(null);

  useEffect(() => {
    if (!accountKey) return;
    const read = () => setBoards(listSavedBoards(accountKey));
    read();
    window.addEventListener(SAVED_BOARDS_EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(SAVED_BOARDS_EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, [accountKey]);

  const nameOf = (board: SavedBoard) =>
    classrooms.find((c) => c.id === board.stageId)?.name ||
    board.name ||
    t('sidebar.whiteboardUntitled');

  return (
    <div className="w-full">
      <div className="grid grid-cols-2 gap-x-5 gap-y-8 md:grid-cols-3 lg:grid-cols-4">
        <button
          disabled={!accountKey}
          onClick={() => accountKey && router.push(`/whiteboards/${createOpenBoard(accountKey)}`)}
          className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border/60 text-muted-foreground transition-colors hover:border-violet-400/70 hover:text-violet-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="size-6" />
          <span className="text-[13px] font-medium">{t('sidebar.whiteboardNew')}</span>
          <span className="text-[11px] opacity-70">{t('sidebar.whiteboardNewHint')}</span>
        </button>

        {boards?.map((board, i) => (
          <motion.div
            key={board.stageId}
            className="group relative"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04, duration: 0.35, ease: 'easeOut' }}
          >
            <Link href={boardHref(board)} className="block">
              <div className="relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-violet-50 to-sky-50 transition-transform duration-200 group-hover:scale-[1.02] dark:from-violet-950/40 dark:to-sky-950/30">
                <PencilRuler className="size-9 text-violet-400/80" />
                <span className="absolute bottom-2 right-3 rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-violet-700 opacity-0 transition-opacity group-hover:opacity-100 dark:bg-slate-900/70 dark:text-violet-300">
                  {t('sidebar.whiteboardContinue')}
                </span>
              </div>
              <div className="mt-2 px-1">
                <p className="truncate text-sm font-medium text-foreground/90">{nameOf(board)}</p>
                <p className="text-[11px] text-muted-foreground/70">
                  {t('sidebar.whiteboardEdited')} {formatDate(board.updatedAt)}
                </p>
              </div>
            </Link>
            {isOpenBoard(board) && accountKey && (
              <button
                onClick={() => removeSavedBoard(accountKey, board.stageId)}
                aria-label={t('sidebar.whiteboardRemove')}
                title={t('sidebar.whiteboardRemove')}
                className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-white/85 text-slate-500 opacity-0 shadow-sm transition-opacity hover:text-red-500 group-hover:opacity-100 dark:bg-slate-900/80"
              >
                <X className="size-3.5" />
              </button>
            )}
          </motion.div>
        ))}
      </div>
      {boards && boards.length === 0 && (
        <p className="pt-8 text-center text-[13px] text-muted-foreground/60">
          {t('sidebar.whiteboardsEmpty')}
        </p>
      )}
    </div>
  );
}
