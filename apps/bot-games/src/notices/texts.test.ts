import { describe, expect, it } from 'vitest';
import { lobbyNoticeText, mention, noticeText } from './texts';

const ANA = { id: 10, firstName: 'Ana', username: 'ana' };
const BRUNO = { id: 11, firstName: 'Bruno <3', username: null };

describe('turn notice texts', () => {
  it('mentions by username, or by id with the escaped name', () => {
    expect(mention(ANA)).toBe('@ana');
    expect(mention(BRUNO)).toBe('<a href="tg://user?id=11">Bruno &lt;3</a>');
  });

  it('says whose turn it is, and who joined at the start', () => {
    expect(noticeText({ gameName: 'Walls', users: [ANA], phrase: "it's your turn" })).toBe(
      "@ana, it's your turn in Walls.",
    );
    expect(
      noticeText({
        gameName: 'Four in a row',
        users: [ANA],
        phrase: "it's your turn",
        joinedName: 'Bruno & co',
      }),
    ).toBe("@ana, Bruno &amp; co joined: it's your turn in Four in a row.");
  });

  it('mentions both players when both are awaited', () => {
    expect(
      noticeText({ gameName: 'Sink the Fleet', users: [ANA, BRUNO], phrase: 'place your fleets' }),
    ).toBe('@ana, <a href="tg://user?id=11">Bruno &lt;3</a>, place your fleets in Sink the Fleet.');
  });
});

describe('lobby notice texts (ADR 0019)', () => {
  it('asks the creator to get ready, or to place their fleet', () => {
    expect(
      lobbyNoticeText({ gameName: 'Walls', user: ANA, joinedName: 'Bruno', setup: false }),
    ).toBe(
      '@ana, Bruno joined your competitive game of Walls: open it and tap Ready within 2 min.',
    );
    expect(
      lobbyNoticeText({ gameName: 'Sink the Fleet', user: ANA, joinedName: 'B<b>', setup: true }),
    ).toBe(
      '@ana, B&lt;b&gt; joined your competitive game of Sink the Fleet: open it and place your ' +
        'fleet within 2 min.',
    );
  });
});
