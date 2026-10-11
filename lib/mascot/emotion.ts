import poses from './poses.json';

/** The mascot's poses (one folder of frames each in public/mascot). */
export const MASCOT_POSES = Object.keys(poses);

export type MascotMode = 'idle' | 'speaking' | 'listening' | 'thinking';

const has = (re: RegExp, text: string) => re.test(text);

// Cues in English and Hindi. Anything else falls back to the calm explaining pose.
const WORRIED = /\b(careful|beware|watch out|mistake|pitfall|common error|avoid|danger|trap)\b|सावधान|गलती|ध्यान रखें/i;
const THUMBS_UP = /\b(correct|exactly|well done|great job|good job|nice work|that'?s right|spot on)\b|बिल्कुल सही|शाबाश|बहुत बढ़िया/i;
const CHEER = /\b(congratulations|we did it|you'?ve learned|let'?s celebrate|great work|you made it)\b|बधाई/i;
const SURPRISED = /\b(surprising|amazing|incredible|wow|unexpected|astonishing|believe it)\b|हैरान|आश्चर्य/i;
const IDEA = /\b(key (idea|point|insight)|remember|insight|the trick|notice that|here'?s why|in other words)\b|याद रखें|मुख्य बात/i;
const THINKING = /\b(think about|imagine|consider|wonder|what if|why do|how do)\b|सोचिए|सोचें|कल्पना/i;
const GREETING = /^\s*(hello|hi|hey|welcome|good (morning|afternoon|evening)|namaste)\b|^\s*(नमस्ते|स्वागत)/i;
const WRITE = /\b(write|note down|formula|equation|step \d|for example, (type|write))\b|लिखिए|लिखें/i;

/**
 * The pose that fits what the mascot is doing. `explicit` is a pose the course author (the model) chose for this
 * line; otherwise the line's wording and punctuation decide. The same expressive pose is never held twice in a
 * row: the second line falls back to the calm explaining pose.
 */
export function poseFor(input: {
  mode: MascotMode;
  text?: string;
  explicit?: string;
  /** A spotlight or laser just pointed at something on the slide. */
  pointing?: boolean;
  previous?: string;
}): string {
  const { mode, text = '', explicit, pointing, previous } = input;
  if (mode === 'listening') return 'listen';
  if (mode === 'thinking') return 'thinking';
  if (mode === 'idle') return 'idle';

  let pose = 'explain';
  if (explicit && MASCOT_POSES.includes(explicit)) pose = explicit;
  else if (pointing) pose = 'point_left'; // the mascot stands bottom-right, the slide is to its left
  else if (has(GREETING, text)) pose = 'happy';
  else if (has(CHEER, text)) pose = 'cheer';
  else if (has(WORRIED, text)) pose = 'worried';
  else if (has(THUMBS_UP, text)) pose = 'thumbs_up';
  else if (has(SURPRISED, text)) pose = 'surprised';
  else if (has(IDEA, text)) pose = 'idea';
  else if (/[?？]\s*$/.test(text.trim()) || has(THINKING, text)) pose = 'thinking';
  else if (has(WRITE, text)) pose = 'write';
  else if (/!/.test(text)) pose = 'happy';

  if (pose === previous && pose !== 'explain') return 'explain';
  return pose;
}
