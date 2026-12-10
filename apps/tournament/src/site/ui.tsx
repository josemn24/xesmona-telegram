// Small presentational pieces shared by the page's sections.
import type { ReactNode } from 'react';
import { GAMES, type GameId } from '../rules/types';
import type { StatusLabel, Tone } from './format';

const TONES: Record<Tone, string> = {
  muted: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400',
  info: 'bg-blue-50 text-accent dark:bg-blue-950 dark:text-blue-300',
  live: 'bg-emerald-50 text-live dark:bg-emerald-950 dark:text-emerald-300',
  warning: 'bg-amber-50 text-warn dark:bg-amber-950 dark:text-amber-300',
  done: 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300',
};

export function Pill({ label }: { label: StatusLabel }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONES[label.tone]}`}
    >
      {label.tone === 'live' && <span className="size-1.5 animate-pulse rounded-full bg-current" />}
      {label.text}
    </span>
  );
}

export function GameBadge({ game }: { game: GameId | undefined }) {
  if (game === undefined) {
    return <span className="text-stone-500 italic dark:text-stone-400">Game to be announced</span>;
  }
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="font-medium">{GAMES[game].name}</span>
      <code className="text-xs text-stone-500 dark:text-stone-400">/{game}</code>
    </span>
  );
}

export function GameLinkButton({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-accent text-xs font-medium whitespace-nowrap hover:underline dark:text-blue-300"
    >
      View game ↗
    </a>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-xl border border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-900 ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
      <h2 className="text-sm font-semibold tracking-wide text-stone-500 uppercase dark:text-stone-400">
        {children}
      </h2>
      {hint && <span className="text-xs text-stone-500 dark:text-stone-400">{hint}</span>}
    </div>
  );
}
