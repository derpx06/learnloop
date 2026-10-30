'use client';

import { Check, CircleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useModelCapabilities } from '@/lib/model-settings/use-model-settings';
import type { SettingsSection } from '@/lib/types/settings';

const DONE_KEY = 'learnloop-welcome-done';

/**
 * First run: checks what Neo can already do (think, speak, listen) and sends the learner to Settings for
 * the rest. Appears only while something is missing, never again once dismissed.
 */
export function WelcomeDialog({
  onOpenSettings,
}: {
  onOpenSettings: (section: SettingsSection) => void;
}) {
  const { t } = useI18n();
  const caps = useModelCapabilities();
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);

  // The browser's built-in speech recognition does not work inside the desktop app (it needs Google's keys),
  // so it does not count as ready there.
  const inDesktop = typeof window !== 'undefined' && Boolean(window.desktop);
  const asrReady = Boolean(caps.asr) && !(inDesktop && caps.asr?.providerId === 'browser-native');

  const rows = [
    {
      id: 'llm',
      section: 'providers' as SettingsSection,
      ready: Boolean(caps.llm),
      title: t('welcome.llm'),
      hint: t('welcome.llmHint'),
    },
    {
      id: 'tts',
      section: 'tts' as SettingsSection,
      ready: Boolean(caps.tts),
      title: t('welcome.tts'),
      hint: t('welcome.ttsHint'),
    },
    {
      id: 'asr',
      section: 'asr' as SettingsSection,
      ready: asrReady,
      title: t('welcome.asr'),
      hint: t('welcome.asrHint'),
    },
  ];

  /* eslint-disable react-hooks/set-state-in-effect -- reads localStorage once the settings have loaded, which can only happen after mount */
  // Decide once the settings have been read: open only when something is missing and it was not dismissed.
  useEffect(() => {
    if (checked || !caps.known) return;
    setChecked(true);
    let done = false;
    try {
      done = localStorage.getItem(DONE_KEY) === '1';
    } catch {
      /* storage unavailable: show once per launch */
    }
    // ?welcome=1 replays it (also handy for testing).
    const forced = new URLSearchParams(window.location.search).get('welcome') === '1';
    if (forced || (!done && !(caps.llm && caps.tts))) setOpen(true);
  }, [caps, checked]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const dismiss = () => {
    try {
      localStorage.setItem(DONE_KEY, '1');
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : dismiss())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-2 flex justify-center">
            <div
              className="ll-pop flex size-20 justify-center overflow-hidden rounded-full"
              style={{ background: 'var(--ll-accent-tint)' }}
            >
              {}
              <img className="neo mt-2 h-auto w-[68px]" src="/mascot/happy/0.png" alt="" />
            </div>
          </div>
          <DialogTitle className="text-center text-xl">{t('welcome.title')}</DialogTitle>
          <DialogDescription className="text-center">{t('welcome.body')}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex items-center gap-3 rounded-xl p-3"
              style={{ background: 'var(--ll-surface)' }}
            >
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-full"
                style={{
                  background: row.ready ? 'var(--ll-ok-tint)' : 'var(--ll-warn-tint)',
                  color: row.ready ? 'var(--ll-ok-ink)' : 'var(--ll-warn-ink)',
                }}
              >
                {row.ready ? <Check className="size-4" /> : <CircleAlert className="size-4" />}
                <span className="sr-only">
                  {row.ready ? t('welcome.ready') : t('welcome.needsSetup')}
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{row.title}</span>
                <span className="block text-xs" style={{ color: 'var(--ll-ink-2)' }}>
                  {row.hint}
                </span>
              </span>
              {!row.ready && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    dismiss();
                    onOpenSettings(row.section);
                  }}
                >
                  {t('welcome.setUp')}
                </Button>
              )}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="ghost" onClick={dismiss}>
            {t('welcome.skip')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
