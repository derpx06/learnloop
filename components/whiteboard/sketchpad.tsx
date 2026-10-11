'use client';

/**
 * The course's AI sketchpad: tldraw with its AI agent, one board per course,
 * shared by the classroom whiteboard and /course/[id]/whiteboard. Given the
 * lesson's whiteboard elements (the classroom), it also shows what the
 * professor draws. Browser only: load it with next/dynamic and `ssr: false`.
 */
import type { PPTElement } from '@openmaic/dsl';

import WhiteboardAgent from '@/lib/tldraw-agent/client/App';

import { LessonBoardSync, lessonShapeUtils } from './lesson-element-shape';

export default function Sketchpad({
  stageId,
  lessonElements,
  pickActive,
  onPick,
  onCancelPick,
}: {
  stageId: string;
  /** The lesson whiteboard's elements, when there is a lesson to mirror. */
  lessonElements?: readonly PPTElement[];
  pickActive?: boolean;
  onPick?: (element: PPTElement) => void;
  onCancelPick?: () => void;
}) {
  return (
    <WhiteboardAgent
      streamUrl={`/api/stages/${encodeURIComponent(stageId)}/whiteboard`}
      storageKey={`learnloop-whiteboard:${stageId}`}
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
    </WhiteboardAgent>
  );
}
