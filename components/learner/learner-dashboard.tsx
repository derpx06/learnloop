'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, Sparkles } from 'lucide-react';

import { AboutYou } from '@/components/learner/about-you';
import { EngineBadge, StandingNote } from '@/components/learner/diagnosis-panel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { useI18n } from '@/lib/hooks/use-i18n';
import type { AttemptView, LearnerProfile, MisconceptionSummary } from '@/lib/learner/profile';
import { MIN_EVIDENCE } from '@/lib/learner/profile';

const shown = (answer: string | string[]) => (Array.isArray(answer) ? answer.join(', ') : answer);

function nextCourseHref(topic: string | null) {
  return topic ? `/?requirement=${encodeURIComponent(topic)}` : '/';
}

function AttemptLine({ attempt }: { attempt: AttemptView }) {
  const { t } = useI18n();
  return (
    <li className="rounded-lg border border-gray-100 dark:border-gray-700 p-3 text-xs space-y-1">
      <div className="flex flex-wrap items-center gap-2 text-gray-500 dark:text-gray-400">
        {attempt.topic && (
          <span>
            {t('learner.from')}: {attempt.topic}
          </span>
        )}
        {attempt.conceptLabel && <Badge variant="secondary">{attempt.conceptLabel}</Badge>}
        <EngineBadge engine={attempt.engine} />
        <span>{new Date(attempt.createdAt).toLocaleString()}</span>
      </div>
      <p>
        <span className="font-medium">{t('learner.youAnswered')}: </span>
        {shown(attempt.answer) || '—'}
      </p>
      {attempt.expected && (
        <p>
          <span className="font-medium">{t('learner.expected')}: </span>
          {attempt.expected}
        </p>
      )}
      {attempt.belief ? (
        <p>
          <span className="font-medium">{t('learner.likelyMisunderstanding')}: </span>
          {attempt.belief}
        </p>
      ) : (
        <p className="text-gray-500">{t('learner.unclear')}</p>
      )}
      {attempt.evidence && (
        <p>
          <span className="font-medium">{t('learner.evidence')}: </span>
          {attempt.evidence}
        </p>
      )}
      {attempt.confidence !== null && (
        <p className="text-gray-500">
          {t('learner.confidence')}: {Math.round(attempt.confidence * 100)}%
          {attempt.confidence < 0.6 && ` (${t('learner.lowConfidence')})`}
        </p>
      )}
      {attempt.clarifyingQuestion && (
        <p>
          <span className="font-medium">{t('learner.askedYou')}: </span>
          {attempt.clarifyingQuestion}
        </p>
      )}
      {attempt.clarification && (
        <p>
          <span className="font-medium">{t('learner.yourReply')}: </span>
          {attempt.clarification.reply}
        </p>
      )}
      <StandingNote standing={attempt.status} />
    </li>
  );
}

function MisconceptionList({
  title,
  items,
  attempts,
}: {
  title: string;
  items: MisconceptionSummary[];
  attempts: Map<string, AttemptView>;
}) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {items.length === 0 && <p className="text-xs text-gray-500">{t('learner.noneActive')}</p>}
        {items.map((m) => (
          <div key={m.misconceptionId} className="space-y-2">
            <p className="text-sm">{m.belief ?? m.misconceptionId}</p>
            <p className="text-xs text-gray-500">
              {[m.conceptLabel, m.topic].filter(Boolean).join(' · ')} ·{' '}
              {t('learner.seenOn', { n: m.questionCount })}
            </p>
            <details className="text-xs">
              <summary className="cursor-pointer text-violet-600 dark:text-violet-400">
                {t('learner.attempts')} ({m.answerIds.length})
              </summary>
              <ul className="mt-2 space-y-2">
                {m.answerIds
                  .map((id) => attempts.get(id))
                  .filter((a): a is AttemptView => !!a)
                  .map((a) => (
                    <AttemptLine key={a.answerId} attempt={a} />
                  ))}
              </ul>
            </details>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function LearnerDashboard() {
  const { t } = useI18n();
  const [profile, setProfile] = useState<LearnerProfile | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/learner/profile')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: { profile: LearnerProfile }) => {
        if (!cancelled) setProfile(d.profile);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const attempts = new Map((profile?.wrongAnswers ?? []).map((a) => [a.answerId, a]));
  const byStatus = (status: MisconceptionSummary['status']) =>
    (profile?.misconceptions ?? []).filter((m) => m.status === status);
  const latestTopic = profile?.topics.at(-1) ?? null;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900 dark:text-gray-300"
        >
          <ArrowLeft className="size-4" />
          {t('learner.back')}
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-50">
            {t('learner.title')}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('learner.subtitle')}</p>
        </div>

        <AboutYou />

        {!profile && !failed && <p className="text-sm text-gray-500">{t('learner.loading')}</p>}
        {failed && <p className="text-sm text-red-600">{t('learner.loadFailed')}</p>}
        {profile && profile.basedOn === 0 && (
          <Card>
            <CardContent className="py-6 text-sm text-gray-600 dark:text-gray-300">
              {t('learner.empty')}
            </CardContent>
          </Card>
        )}

        {profile && profile.basedOn > 0 && (
          <>
            <Card>
              <CardContent className="py-6 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-semibold">
                      {t('learner.level', { level: profile.level })}
                    </span>
                    <Badge>{t(`learner.levelLabel${profile.level}`)}</Badge>
                  </div>
                  <p className="text-xs text-gray-500">
                    {profile.enoughEvidence
                      ? t('learner.basedOn', { n: profile.basedOn })
                      : t('learner.notEnough', { min: MIN_EVIDENCE })}
                  </p>
                  {profile.retakesIgnored > 0 && (
                    <p className="text-xs text-gray-500">
                      {t('learner.retakesIgnored', { n: profile.retakesIgnored })}
                    </p>
                  )}
                  {profile.topics.length > 0 && (
                    <p className="text-xs text-gray-500">
                      {t('learner.topics')}: {profile.topics.join(' · ')}
                    </p>
                  )}
                </div>
                {latestTopic && (
                  <Button asChild>
                    <Link href={nextCourseHref(latestTopic)}>
                      <Sparkles className="size-4" />
                      {t('learner.nextCourse')}
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{t('learner.concepts')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {profile.concepts.map((c) => (
                  <div key={c.conceptId} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span>
                        {c.conceptLabel ?? c.conceptId}
                        {c.topic && <span className="text-gray-400"> · {c.topic}</span>}
                      </span>
                      <span className="text-gray-500">
                        {t('learner.conceptLine', { correct: c.correct, attempts: c.attempts })} ·{' '}
                        {Math.round(c.score * 100)}%
                      </span>
                    </div>
                    <Progress value={Math.round(c.score * 100)} />
                  </div>
                ))}
              </CardContent>
            </Card>

            <MisconceptionList
              title={t('learner.activeTitle')}
              items={byStatus('active')}
              attempts={attempts}
            />
            <MisconceptionList
              title={t('learner.slipsTitle')}
              items={byStatus('slip')}
              attempts={attempts}
            />
            <MisconceptionList
              title={t('learner.resolvedTitle')}
              items={byStatus('resolved')}
              attempts={attempts}
            />

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{t('learner.wrongTitle')}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {profile.wrongAnswers.map((a) => (
                    <AttemptLine key={a.answerId} attempt={a} />
                  ))}
                </ul>
              </CardContent>
            </Card>
          </>
        )}

        <p className="text-xs text-gray-500 dark:text-gray-400 border-t pt-4">
          {t('learner.supportsTeacher')}
        </p>
      </div>
    </div>
  );
}
