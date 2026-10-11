'use client';

/**
 * The course's AI sketchpad: tldraw with its AI agent, one board per course,
 * shared by the classroom whiteboard and /course/[id]/whiteboard. Given the
 * lesson's whiteboard elements (the classroom), it also shows what the
 * professor draws, and the tutor mascot draws and explains along. Browser only: load it with next/dynamic and `ssr: false`.
 */
import { useEffect } from 'react';
import { useEditor } from 'tldraw';
import type { PPTElement } from '@openmaic/dsl';

import WhiteboardAgent from '@/lib/tldraw-agent/client/App';

import { LessonBoardSync, lessonShapeUtils } from './lesson-element-shape';
import { registerSketchEditor } from './learner-sketch';
import { WhiteboardMascot } from './whiteboard-mascot';

/** Lets the classroom chat describe the learner's drawings to the agents. */
function SketchRegistrar() {
  const editor = useEditor();
  useEffect(() => registerSketchEditor(editor), [editor]);
  return null;
}

export default function Sketchpad({
  stageId,
  lessonElements,
  pickActive,
  onPick,
  onCancelPick,
  speech,
}: {
  stageId: string;
  /** The lesson whiteboard's elements, when there is a lesson to mirror. */
  lessonElements?: readonly PPTElement[];
  pickActive?: boolean;
  onPick?: (element: PPTElement) => void;
  onCancelPick?: () => void;
  /** What the professor is saying now, for the mascot's speech bubble. */
  speech?: string | null;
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
      <WhiteboardMascot speech={speech} />
      <SketchRegistrar />
    </WhiteboardAgent>
  );
}
