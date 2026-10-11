'use client';

/**
 * "About you": what the student tells us (a small form) and what the tutor
 * noted from their chat, each removable. These notes shape examples, pace and
 * framing in their courses and chat; they never change the level.
 */
import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Trash2, UserRound } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/lib/hooks/use-i18n';
import type { LearnerNote, LearnerNoteCategory } from '@/lib/learner/types';

const CATEGORIES: LearnerNoteCategory[] = ['goal', 'background', 'interest', 'preference', 'struggle'];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function AboutYou() {
  const { t } = useI18n();
  const [notes, setNotes] = useState<LearnerNote[] | null>(null);
  const [category, setCategory] = useState<LearnerNoteCategory>('goal');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/learner/context', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      setNotes(((await r.json()) as { notes: LearnerNote[] }).notes);
    } catch {
      setError(t('learner.notesLoadFailed'));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    if (text.trim().length < 2 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/learner/context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, text: text.trim() }),
      });
      if (!r.ok) throw new Error(String(r.status));
      setText('');
      await load();
    } catch {
      setError(t('learner.noteSaveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (noteId: string) => {
    setError(null);
    try {
      const r = await fetch('/api/learner/context', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ noteId }),
      });
      if (!r.ok) throw new Error(String(r.status));
      await load();
    } catch {
      setError(t('learner.noteSaveFailed'));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{t('learner.aboutTitle')}</CardTitle>
        <p className="text-xs text-gray-500 dark:text-gray-400">{t('learner.aboutHint')}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="about-category">
            {t('learner.noteCategory')}
          </label>
          <select
            id="about-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as LearnerNoteCategory)}
            className="h-9 rounded-md border border-gray-200 bg-transparent px-2 text-sm dark:border-gray-700"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`learner.noteCategory${cap(c)}`)}
              </option>
            ))}
          </select>
          <Input
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void add();
            }}
            placeholder={t(`learner.notePlaceholder${cap(category)}`)}
            aria-label={t('learner.noteText')}
          />
          <Button onClick={() => void add()} disabled={busy || text.trim().length < 2}>
            {t('learner.addNote')}
          </Button>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}

        <div className="space-y-2">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-200">{t('learner.remembersTitle')}</p>
          {notes && notes.length === 0 && <p className="text-xs text-gray-500">{t('learner.noNotes')}</p>}
          <ul className="space-y-2">
            {(notes ?? []).map((n) => (
              <li
                key={n.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-gray-100 p-3 text-xs dark:border-gray-700"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-gray-500">
                    <Badge variant="secondary">{t(`learner.noteCategory${cap(n.category)}`)}</Badge>
                    {n.source === 'chat' ? (
                      <span className="inline-flex items-center gap-1">
                        <MessageCircle className="size-3" aria-hidden />
                        {t('learner.fromChat')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="size-3" aria-hidden />
                        {t('learner.fromYou')}
                      </span>
                    )}
                    <span>{new Date(n.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="text-sm text-gray-800 dark:text-gray-100">{n.text}</p>
                  {n.quote && (
                    <p className="text-gray-500">
                      {t('learner.youSaid')}: “{n.quote}”
                    </p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('learner.deleteNote')}
                  onClick={() => void remove(n.id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
