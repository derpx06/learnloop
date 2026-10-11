'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'motion/react';
import { Loader2, Maximize2, Minimize2, PencilLine } from 'lucide-react';
import type { PPTElement } from '@openmaic/dsl';
import type { WhiteboardElementReference } from '@/lib/types/chat';
import { getDisplayedWhiteboard } from '@/lib/whiteboard/element-reference';
import { useStageStore } from '@/lib/store';
import { useCanvasStore } from '@/lib/store/canvas';
import { useI18n } from '@/lib/hooks/use-i18n';
import { refreshWhiteboardRuntimeProjection } from '@/lib/whiteboard/runtime/browser-projection';

// The course's AI sketchpad (tldraw + its agent). Browser only.
const Sketchpad = dynamic(() => import('./sketchpad'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="size-6 animate-spin text-purple-500" />
    </div>
  ),
});

const NO_ELEMENTS: readonly PPTElement[] = [];

interface WhiteboardProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly elementPickActive?: boolean;
  readonly whiteboardElementReference?: WhiteboardElementReference;
  readonly onPickElement?: (element: PPTElement) => void;
  readonly onCancelElementPick?: () => void;
  /** What the professor is saying now, for the mascot's speech bubble. */
  readonly speech?: string;
}

/**
 * The classroom whiteboard: the course's AI sketchpad (shared with
 * /course/[id]/whiteboard), with what the professor draws during the lesson
 * mirrored onto it.
 */
export function Whiteboard({
  isOpen,
  onClose,
  elementPickActive,
  onPickElement,
  onCancelElementPick,
  speech,
}: WhiteboardProps) {
  const { t } = useI18n();
  const boardRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const stage = useStageStore.use.stage();
  const previousStageIdRef = useRef<string | undefined>(undefined);
  const wasOpenRef = useRef(isOpen);
  const runtimeProjection = useCanvasStore.use.runtimeWhiteboardProjection();

  const { source, whiteboard } = getDisplayedWhiteboard(stage, runtimeProjection);
  const runtimeAuthoritative = source === 'runtime_store';
  const lessonElements = whiteboard?.elements ?? NO_ELEMENTS;

  useEffect(() => {
    const onFullscreenChange = () => {
      setFullscreen(document.fullscreenElement === boardRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement === boardRef.current) {
      void document.exitFullscreen();
    } else {
      void boardRef.current?.requestFullscreen?.();
    }
  };

  useEffect(() => {
    const stageId = stage?.id;
    const stageChanged = previousStageIdRef.current !== stageId;
    const opened = !wasOpenRef.current && isOpen;
    previousStageIdRef.current = stageId;
    wasOpenRef.current = isOpen;

    if (!stageId) {
      useCanvasStore.getState().clearRuntimeWhiteboardProjection();
      return;
    }
    if (stageChanged || opened) {
      void refreshWhiteboardRuntimeProjection(stageId);
    }
  }, [isOpen, stage?.id]);

  return (
    <>
      {/* Main Whiteboard Overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={boardRef}
            initial={{ opacity: 0, scale: 0.92, y: 30 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: {
                type: 'spring',
                stiffness: 120,
                damping: 18,
                mass: 1.2,
              },
            }}
            exit={{
              opacity: 0,
              scale: 0.95,
              y: 16,
              transition: { duration: 0.5, ease: [0.4, 0, 0.2, 1] },
            }}
            className={`absolute inset-4 pointer-events-auto bg-white/95 dark:bg-gray-800/95 backdrop-blur-2xl rounded-3xl shadow-[0_32px_80px_-20px_rgba(0,0,0,0.25)] border-2 border-purple-200/60 dark:border-purple-700/60 flex flex-col overflow-hidden z-[120] ring-4 ring-purple-100/40 dark:ring-purple-800/40 ${fullscreen ? '!inset-0 !rounded-none !border-0 !ring-0' : ''}`}
          >
            {/* Header */}
            <div className="h-14 px-6 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between shrink-0 bg-white/50 dark:bg-gray-800/50">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center text-purple-600 dark:text-purple-400">
                  <PencilLine className="w-4 h-4" />
                </div>
                <span className="font-bold text-gray-800 dark:text-gray-200 tracking-tight">
                  {t('whiteboard.title')}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="p-2 text-gray-400 dark:text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                  title={t(fullscreen ? 'study.exitFullscreen' : 'study.fullscreen')}
                  aria-label={t(fullscreen ? 'study.exitFullscreen' : 'study.fullscreen')}
                >
                  {fullscreen ? (
                    <Minimize2 className="w-5 h-5" />
                  ) : (
                    <Maximize2 className="w-5 h-5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 text-gray-400 dark:text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                  title={t('whiteboard.minimize')}
                  aria-label={t('whiteboard.minimize')}
                >
                  <Minimize2 className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Whiteboard Content Area */}
            <div className="flex-1 relative overflow-hidden bg-white dark:bg-gray-900">
              {stage?.id && (
                <Sketchpad
                  stageId={stage.id}
                  courseName={stage.name}
                  lessonElements={lessonElements}
                  pickActive={Boolean(elementPickActive) && !runtimeAuthoritative}
                  onPick={onPickElement}
                  onCancelPick={onCancelElementPick}
                  speech={speech}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
