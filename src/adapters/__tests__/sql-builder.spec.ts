import { quoteIdentifier, chunkRows } from '../sql-builder';

describe('quoteIdentifier', () => {
  it('quotes reserved words', () => {
    expect(quoteIdentifier('order', '"')).toBe('"order"');
    expect(quoteIdentifier('group', '`')).toBe('`group`');
  });
  it('quotes schema-qualified names part by part', () => {
    expect(quoteIdentifier('public.users', '"')).toBe('"public"."users"');
  });
  it('doubles embedded quote characters', () => {
    expect(quoteIdentifier('we"ird', '"')).toBe('"we""ird"');
    expect(quoteIdentifier('we`ird', '`')).toBe('`we``ird`');
  });
});

describe('chunkRows', () => {
  it('keeps every chunk under the parameter limit', () => {
    const rows = Array.from({ length: 7000 }, (_, i) => i);
    const chunks = chunkRows(rows, 10, 65535);
    expect(chunks.flat()).toHaveLength(7000);
    expect(Math.max(...chunks.map(c => c.length)) * 10).toBeLessThanOrEqual(65535);
  });
  it('caps rows per chunk', () => {
    expect(chunkRows(Array.from({ length: 2500 }), 1, 65535, 1000).map(c => c.length)).toEqual([1000, 1000, 500]);
  });
});
