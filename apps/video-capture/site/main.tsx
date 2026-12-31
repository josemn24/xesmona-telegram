// The tournament site's real table and bracket, driven by the recorder: `window.__show` moves to
// another moment, and what changed slides or lights up. The site itself has no such animations.
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { QUALIFIERS } from '../../tournament/src/rules/playoff';
import { BracketSection, Table, type Context } from '../../tournament/src/site/sections';
import { buildView } from '../../tournament/src/site/view';
import { ROUNDS, sceneData, type Scene } from './scenes';
import './index.css';

/** The rows of the table by player, and the cards of the bracket in order. */
const rows = () =>
  new Map(
    [...document.querySelectorAll<HTMLTableRowElement>('tbody tr')].map((row) => [
      row.cells[1]?.textContent ?? '',
      row,
    ]),
  );
const cards = () => [...document.querySelectorAll<HTMLElement>('section .grid > div')];

/** Slides each row from where it was, the ones going up over the ones going down. */
function useSlidingRows(scene: Scene) {
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const now = rows();
    const before = tops.current;
    // All measured before any row is animated, which would change what is read.
    tops.current = new Map([...now].map(([player, row]) => [player, row.offsetTop]));
    for (const [player, row] of now) {
      const top = tops.current.get(player) ?? 0;
      const from = (before.get(player) ?? top) - top;
      if (from === 0) continue;
      const zIndex = from > 0 ? 1 : 0;
      row.animate(
        [
          { transform: `translateY(${from}px)`, position: 'relative', zIndex },
          { transform: 'none', position: 'relative', zIndex },
        ],
        { duration: 480, easing: 'cubic-bezier(.3,0,.2,1)' },
      );
    }
  }, [scene]);
}

/** Lights up the ties that have just changed. */
function useLitCards(scene: Scene) {
  const texts = useRef<string[]>([]);
  useLayoutEffect(() => {
    const now = cards();
    now.forEach((card, i) => {
      const before = texts.current[i];
      if (before === undefined || before === card.textContent) return;
      card.animate(
        [
          { boxShadow: '0 0 0 3px rgb(52 211 153)' },
          { boxShadow: '0 0 0 3px rgb(52 211 153 / 0)' },
        ],
        { duration: 800, easing: 'ease-in' },
      );
    });
    texts.current = now.map((card) => card.textContent ?? '');
  }, [scene]);
}

function Page({ first }: { first: Scene }) {
  const [scene, setScene] = useState(first);
  useLayoutEffect(() => {
    window.__show = (next) => flushSync(() => setScene(next));
  }, []);
  useSlidingRows(scene);
  useLitCards(scene);

  const { tournament, now } = sceneData(scene);
  const view = buildView(tournament, now);
  const names = new Map(tournament.players.map(({ id, name }) => [id, name]));
  const ctx: Context = { name: (id) => names.get(id) ?? id, timeZone: tournament.timeZone, now };
  const played = view.rounds.reduce((sum, round) => sum + round.played, 0);
  const phase =
    scene.show === 'table'
      ? `Liga · jornada ${Math.max(1, scene.roundsPlayed)} de ${ROUNDS} · ${played}/${tournament.matches.length} partidos`
      : 'Eliminatorias';
  return (
    <main className="mx-auto max-w-xl px-3 pt-4 pb-10">
      <header className="mb-4 px-1">
        <h1 className="text-2xl font-bold tracking-tight">{tournament.name}</h1>
        <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">{phase}</p>
      </header>
      {scene.show === 'table' ? (
        <Table
          table={view.table}
          playoff={view.bracket.playoff}
          ctx={ctx}
          qualifiers={QUALIFIERS}
        />
      ) : (
        <BracketSection view={view} ctx={ctx} />
      )}
    </main>
  );
}

declare global {
  interface Window {
    __show: (scene: Scene) => void;
  }
}

const first: Scene =
  window.location.hash === '#bracket'
    ? { show: 'bracket', tiesPlayed: 0 }
    : { show: 'table', roundsPlayed: 0 };
createRoot(document.getElementById('root')!).render(<Page first={first} />);
