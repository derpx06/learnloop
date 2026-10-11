'use client';

import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/lib/hooks/use-i18n';
import type { DiagnosisEngine, QuizDiagnosisView } from '@/lib/learner/types';
import { cn } from '@/lib/utils';

/** Which engine produced a diagnosis: `rules`, or `rules + AI`. */
export function EngineBadge({ engine }: { engine: DiagnosisEngine | null }) {
  const { t } = useI18n();
  if (!engine) return null;
  return (
    <Badge
      variant="outline"
      title={t('learner.engineHint')}
      className={cn(
        'font-mono text-[10px]',
        engine === 'rules + AI'
          ? 'border-violet-300 text-violet-700 dark:border-violet-700 dark:text-violet-300'
          : 'border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300',
      )}
    >
      {engine === 'rules + AI' ? t('learner.engineRulesAi') : t('learner.engineRules')}
    </Badge>
  );
}

export function StandingNote({ standing }: { standing: QuizDiagnosisView['standing'] }) {
  const { t } = useI18n();
  if (!standing) return null;
  return (
    <p
      className={cn(
        'text-[11px]',
        standing === 'active' && 'text-red-600 dark:text-red-400',
        standing === 'slip' && 'text-amber-600 dark:text-amber-400',
        standing === 'resolved' && 'text-emerald-600 dark:text-emerald-400',
      )}
    >
      {t(`learner.${standing}`)}
    </p>
  );
}

/** A wrong answer's diagnosis in the quiz review, with the clarifying question when unclear. */
export function DiagnosisPanel({
  diagnosis: initial,
  expected,
}: {
  diagnosis: QuizDiagnosisView;
  expected?: string | null;
}) {
  const { t } = useI18n();
  const [diagnosis, setDiagnosis] = useState(initial);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replied, setReplied] = useState(false);

  const send = async () => {
    if (!reply.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/learner/clarify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answerId: diagnosis.answerId, reply }),
      });
      if (res.status === 409) {
        setError(t('learner.replyAlready'));
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { diagnosis: Omit<QuizDiagnosisView, 'answerId'> };
      setDiagnosis({ ...data.diagnosis, answerId: diagnosis.answerId });
      setReplied(true);
    } catch {
      setError(t('learner.replyFailed'));
    } finally {
      setSending(false);
    }
  };

  const lowConfidence = diagnosis.confidence < 0.6;
  return (
    <div className="mt-3 p-3 rounded-lg bg-amber-50/60 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 text-xs text-gray-700 dark:text-gray-200 space-y-1.5">
      {expected && (
        <p>
          <span className="font-medium">{t('learner.expected')}: </span>
          {expected}
        </p>
      )}
      {diagnosis.status === 'diagnosed' ? (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium">{t('learner.likelyMisunderstanding')}:</span>
            <EngineBadge engine={diagnosis.engine} />
          </div>
          <p>{diagnosis.belief}</p>
          {diagnosis.evidence && (
            <p>
              <span className="font-medium">{t('learner.evidence')}: </span>
              {diagnosis.evidence}
            </p>
          )}
          <p className="text-gray-500 dark:text-gray-400">
            {t('learner.confidence')}: {Math.round(diagnosis.confidence * 100)}%
            {lowConfidence && ` (${t('learner.lowConfidence')})`}
          </p>
          <StandingNote standing={diagnosis.standing} />
        </>
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium">
              {diagnosis.evidence === 'No answer given'
                ? t('learner.noAnswer')
                : t('learner.unclear')}
            </span>
            <EngineBadge engine={diagnosis.engine} />
          </div>
          {replied && <p>{t('learner.stillUnclear')}</p>}
          {!replied && diagnosis.clarifyingQuestion && (
            <div className="space-y-1.5">
              <p>
                <span className="font-medium">{t('learner.askedYou')}: </span>
                {diagnosis.clarifyingQuestion}
              </p>
              <Textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder={t('learner.replyPlaceholder')}
                maxLength={2000}
                rows={2}
                className="text-xs bg-white dark:bg-gray-900"
              />
              <Button size="sm" onClick={send} disabled={sending || !reply.trim()}>
                {sending ? t('learner.sending') : t('learner.sendReply')}
              </Button>
            </div>
          )}
          {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
        </>
      )}
    </div>
  );
}
