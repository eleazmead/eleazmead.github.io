import { SerialIssueError, checkIssuedBatch } from './bingo-serial-api.service';

const ok = (count: number, free = 12, batch = '7K3Q') => ({
  status: 'ok',
  batch,
  serials: Array.from(
    { length: count },
    (_, i) =>
      `EM${batch}${'0123456789ABCDEFGHJKMNPQRSTVWXYZ'[free]}${String(i + 1).padStart(4, '0')}ABCD2345`,
  ),
});

describe('checkIssuedBatch', () => {
  it('accepts a complete, consistent batch', () => {
    const issued = checkIssuedBatch(ok(5), 5, 12);
    expect(issued.batch).toBe('7K3Q');
    expect(issued.serials.length).toBe(5);
  });

  it.each([
    ['an error status', { ...ok(3), status: 'error' }],
    ['no batch code', { ...ok(3), batch: '' }],
    ['no serial list', { status: 'ok', batch: '7K3Q' }],
    ['the wrong number of serials', ok(2)],
    ['a serial that is not valid text', { ...ok(3), serials: ['EM', 'x', 'y'] }],
    ['a serial from another batch', { ...ok(3), serials: ok(3, 12, 'ABCD').serials }],
    ['a different free slot', ok(3, 5)],
    ['serials out of order', { ...ok(3), serials: [...ok(3).serials].reverse() }],
  ])('rejects %s', (_, response) => {
    expect(() => checkIssuedBatch(response, 3, 12)).toThrow(SerialIssueError);
  });

  it('refuses more cards than a batch allows', () => {
    expect(() => checkIssuedBatch(ok(301), 301, 12)).toThrow(SerialIssueError);
  });
});
