/**
 * The whiteboards an account has used, so the dashboard can list them and the learner can pick one up again.
 * The boards themselves (and the chat with the whiteboard agent) are saved by tldraw in this browser under a
 * key that includes the account, so two accounts on one browser never see each other's boards. This index is
 * the account's list of which courses have a board worth continuing.
 */

export interface SavedBoard {
  /** A course id for a course board, or a `wb-…` id for an open (course-less) whiteboard. */
  stageId: string;
  /** `open` boards belong to no course: they start empty and are titled after the first discussion. */
  kind?: 'course' | 'open';
  name: string;
  /** ms since epoch of the last change */
  updatedAt: number;
}

const INDEX_KEY = 'learnloop:whiteboards:';
const MAX_BOARDS = 50;

/** The tldraw persistence key of one account's board for one course. */
export function boardStorageKey(accountKey: string, stageId: string): string {
  return `learnloop-whiteboard:${accountKey}:${stageId}`;
}

export function listSavedBoards(accountKey: string): SavedBoard[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY + accountKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (b): b is SavedBoard =>
          !!b &&
          typeof b.stageId === 'string' &&
          typeof b.name === 'string' &&
          typeof b.updatedAt === 'number',
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function write(accountKey: string, boards: SavedBoard[]): void {
  localStorage.setItem(INDEX_KEY + accountKey, JSON.stringify(boards.slice(0, MAX_BOARDS)));
  window.dispatchEvent(new Event(SAVED_BOARDS_EVENT));
}

export const isOpenBoard = (board: SavedBoard) => board.kind === 'open';

/** Where a saved board is opened. */
export function boardHref(board: SavedBoard): string {
  const id = encodeURIComponent(board.stageId);
  return isOpenBoard(board) ? `/whiteboards/${id}` : `/course/${id}/whiteboard`;
}

/** A new, empty whiteboard that belongs to no course; returns its id. Its title is set after the first discussion. */
export function createOpenBoard(accountKey: string): string {
  // getRandomValues works on plain-http pages too; randomUUID exists only on secure ones
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = `wb-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  try {
    write(accountKey, [
      { stageId: id, kind: 'open', name: '', updatedAt: Date.now() },
      ...listSavedBoards(accountKey),
    ]);
  } catch {
    /* storage unavailable: the board still opens, it is just not listed */
  }
  return id;
}

export function renameSavedBoard(accountKey: string, stageId: string, name: string): void {
  try {
    write(
      accountKey,
      listSavedBoards(accountKey).map((b) => (b.stageId === stageId ? { ...b, name } : b)),
    );
  } catch {
    /* not saved */
  }
}

export function removeSavedBoard(accountKey: string, stageId: string): void {
  try {
    write(
      accountKey,
      listSavedBoards(accountKey).filter((b) => b.stageId !== stageId),
    );
  } catch {
    /* not saved */
  }
}

/** Record that this account's board has content (or changed just now). A name already given is kept for open boards. */
export function touchSavedBoard(
  accountKey: string,
  stageId: string,
  name: string,
  kind: 'course' | 'open' = 'course',
): void {
  try {
    const all = listSavedBoards(accountKey);
    const existing = all.find((b) => b.stageId === stageId);
    const others = all.filter((b) => b.stageId !== stageId);
    const keptName = kind === 'open' ? (existing?.name ?? name) : name;
    const next = [{ stageId, kind, name: keptName, updatedAt: Date.now() }, ...others].slice(
      0,
      MAX_BOARDS,
    );
    write(accountKey, next);
  } catch {
    /* storage unavailable: the board still works, it is just not listed */
  }
}

export const SAVED_BOARDS_EVENT = 'learnloop:whiteboards-changed';
