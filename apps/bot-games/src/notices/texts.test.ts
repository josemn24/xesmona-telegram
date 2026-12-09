import { describe, expect, it } from 'vitest';
import { mention, noticeText } from './texts';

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
