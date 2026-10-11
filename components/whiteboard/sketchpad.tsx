'use client';

/**
 * The course's AI sketchpad: tldraw with its AI agent, one board per course,
 * shared by the classroom whiteboard and /course/[id]/whiteboard. Given the
 * lesson's whiteboard elements (the classroom), it also shows what the
 * professor draws, and the tutor mascot draws and explains along. Browser only: load it with next/dynamic and `ssr: false`.
 */
import { useEffect } from 'react';
import { useEditor, useValue } from 'tldraw';
import type { PPTElement } from '@openmaic/dsl';

import WhiteboardAgent from '@/lib/tldraw-agent/client/App';
import { useAccountKey } from '@/lib/hooks/use-account-key';
import { useTldrawAgentApp } from '@/lib/tldraw-agent/client/agent/TldrawAgentAppProvider';
import { boardStorageKey, touchSavedBoard } from '@/lib/whiteboard/saved-boards';

import { LessonBoardSync, lessonShapeUtils } from './lesson-element-shape';
import { registerSketchEditor } from './learner-sketch';
import { WhiteboardMascot } from './whiteboard-mascot';

/** Lets the classroom chat describe the learner's drawings to the agents. */
function SketchRegistrar() {
  const editor = useEditor();
  useEffect(() => registerSketchEditor(editor), [editor]);
  return null;
}

/** Lists this account's board in the dashboard's Whiteboards section once it has something on it. */
function BoardIndexer({
  accountKey,
  stageId,
  name,
  kind,
}: {
  accountKey: string;
  stageId: string;
  name: string;
  kind: 'course' | 'open';
}) {
  const editor = useEditor();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const note = () => {
      if (editor.getCurrentPageShapeIds().size > 0)
        touchSavedBoard(accountKey, stageId, name, kind);
    };
    note();
    const stop = editor.store.listen(
      () => {
        clearTimeout(timer);
        timer = setTimeout(note, 800);
      },
      { source: 'user', scope: 'document' },
    );
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [editor, accountKey, stageId, name, kind]);
  return null;
}

/** A short title from the learner's first question: "Explain how photosynthesis works, please!" -> "Explain how photosynthesis works". */
export function titleFromMessage(message: string): string {
  const firstLine = message.replace(/\s+/g, ' ').trim();
  const cleaned = firstLine
    .replace(/[,;:!?.\s]+$/g, '')
    .replace(/^(please|can you|could you|hey|hi)[,\s]+/i, '');
  const text = cleaned || firstLine;
  return text.length <= 48 ? text : `${text.slice(0, 47).replace(/\s+\S*$/, '')}…`;
}

/**
 * Names an untitled open whiteboard once its first discussion is done (the agent answered and stopped), the way
 * a new chat gets its title: from what the learner first asked.
 */
function BoardTitler({ onTitle }: { onTitle: (title: string) => void }) {
  const app = useTldrawAgentApp();
  const firstQuestion = useValue(
    'first question',
    () => {
      // The agent is created a moment after the board mounts.
      const agent = app.agents.getAgent();
      if (!agent) return null;
      const history = agent.chat.getHistory();
      const asked = history.find(
        (item) =>
          item.type === 'prompt' && (item.userFacingMessage ?? item.agentFacingMessage)?.trim(),
      );
      const answered = history.some((item) => item.type === 'action');
      if (!asked || asked.type !== 'prompt' || !answered || agent.requests.isGenerating())
        return null;
      return asked.userFacingMessage ?? asked.agentFacingMessage;
    },
    [app],
  );
  useEffect(() => {
    if (firstQuestion) onTitle(titleFromMessage(firstQuestion));
  }, [firstQuestion, onTitle]);
  return null;
}

export default function Sketchpad({
  stageId,
  courseName,
  open = false,
  needsTitle = false,
  onTitle,
  lessonElements,
  pickActive,
  onPick,
  onCancelPick,
  speech,
}: {
  stageId: string;
  /** The course's name, shown in the dashboard's Whiteboards list. */
  courseName?: string;
  /** An open whiteboard: `stageId` is the board's own id and no course is involved. */
  open?: boolean;
  /** The board has no title yet; `onTitle` is called with one once its first discussion is done. */
  needsTitle?: boolean;
  onTitle?: (title: string) => void;
  /** The lesson whiteboard's elements, when there is a lesson to mirror. */
  lessonElements?: readonly PPTElement[];
  pickActive?: boolean;
  onPick?: (element: PPTElement) => void;
  onCancelPick?: () => void;
  /** What the professor is saying now, for the mascot's speech bubble. */
  speech?: string | null;
}) {
  // The board is saved per account: wait to know whose it is.
  const accountKey = useAccountKey();
  if (accountKey === undefined) return null;
  return (
    <WhiteboardAgent
      streamUrl={open ? '/api/whiteboard' : `/api/stages/${encodeURIComponent(stageId)}/whiteboard`}
      storageKey={boardStorageKey(accountKey ?? 'anonymous', open ? `open:${stageId}` : stageId)}
      shapeUtils={lessonShapeUtils}
    >
      {lessonElements && (
        <LessonBoardSync
          elements={lessonElements}
          pickActive={pickActive}
          onPick={onPick}
          onCancelPick={onCancelPick}
        />
      )}
      <WhiteboardMascot speech={speech} voice={!lessonElements} />
      <SketchRegistrar />
      {needsTitle && onTitle && <BoardTitler onTitle={onTitle} />}
      {accountKey && (
        <BoardIndexer
          accountKey={accountKey}
          stageId={stageId}
          name={courseName ?? ''}
          kind={open ? 'open' : 'course'}
        />
      )}
    </WhiteboardAgent>
  );
}
