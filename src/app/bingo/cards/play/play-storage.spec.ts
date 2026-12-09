import { loadPlay, loadPrefs, savePlay, savePrefs } from './play-storage';
import { makeMark } from './stamp-data';

describe('play storage', () => {
  beforeEach(() => localStorage.clear());

  it("keeps a card's stamps and their order across a reload", () => {
    const state = {
      marks: { 3: makeMark('heart', 'red'), 12: makeMark('star', 'gold') },
      order: [12, 3],
      undoable: 3,
    };
    savePlay('EM-TEST', state);
    expect(loadPlay('EM-TEST')).toEqual(state);
  });

  it('keeps each card apart', () => {
    savePlay('EM-A', { marks: { 1: makeMark('dot', 'ink') }, order: [1], undoable: 1 });
    expect(loadPlay('EM-B').order).toEqual([]);
  });

  it('drops anything it cannot draw instead of failing', () => {
    const good = makeMark('heart', 'red');
    localStorage.setItem(
      'eleazmead.bingo.play.v1.EM-X',
      JSON.stringify({ marks: { 2: good, 5: { icon: 'skull' } }, order: [2, 5, 2, 99] }),
    );
    expect(loadPlay('EM-X')).toEqual({ marks: { 2: good }, order: [2], undoable: null });
    localStorage.setItem('eleazmead.bingo.play.v1.EM-Y', '{not json');
    expect(loadPlay('EM-Y').order).toEqual([]);
  });

  it('defaults to a red heart and remembers a new choice', () => {
    expect(loadPrefs()).toEqual({ icon: 'heart', color: 'red' });
    savePrefs({ icon: 'flower', color: 'gold' });
    expect(loadPrefs()).toEqual({ icon: 'flower', color: 'gold' });
  });

  it('allows undo only for the latest stamp', () => {
    const marks = { 4: makeMark('heart', 'red'), 9: makeMark('heart', 'red') };
    localStorage.setItem(
      'eleazmead.bingo.play.v1.EM-U',
      JSON.stringify({ marks, order: [4, 9], undoable: 4 }),
    );
    expect(loadPlay('EM-U').undoable).toBeNull();
  });
});
