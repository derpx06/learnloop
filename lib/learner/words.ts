/**
 * Content words of a text: lowercase letter/digit runs of 4+ characters that
 * are not filler. `contentWords` is the diagnosis's keyword reading (unchanged
 * list); `topicWords` also drops words every course request says ("learn",
 * "course", …) and is what the brief uses to find related history. Pure.
 */
const STOPWORDS = new Set(
  'thinks think that this with from have they their there what when which will would about into than then them only also because just more most some such does each other were your'.split(
    ' ',
  ),
);
const COURSE_FILLER = new Set(
  'learn learning course lesson lessons want teach basics basic introduction intro beginner beginners explain understand works work make please simple short'.split(
    ' ',
  ),
);

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function contentWords(text: string): Set<string> {
  return new Set(words(text).filter((w) => w.length >= 4 && !STOPWORDS.has(w)));
}

export function topicWords(text: string): Set<string> {
  return new Set([...contentWords(text)].filter((w) => !COURSE_FILLER.has(w)));
}

/** True when `text` shares a topic word with `topic` (a word set from `topicWords`). */
export function relatesTo(topic: ReadonlySet<string>, text: string | null | undefined): boolean {
  if (!text) return false;
  for (const w of topicWords(text)) if (topic.has(w)) return true;
  return false;
}
