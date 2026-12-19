import { runInTransaction, TransactionControl } from '../transaction';

function control(overrides: Partial<TransactionControl> = {}) {
  const calls: string[] = [];
  const base: TransactionControl = {
    begin: async () => calls.push('begin'),
    commit: async () => calls.push('commit'),
    rollback: async () => calls.push('rollback'),
    release: broken => { calls.push(`release(${broken})`); },
  };
  return { calls, control: { ...base, ...overrides } };
}

describe('runInTransaction', () => {
  it('commits and releases a healthy connection', async () => {
    const { calls, control: c } = control();
    await expect(runInTransaction(c, async () => 42)).resolves.toBe(42);
    expect(calls).toEqual(['begin', 'commit', 'release(false)']);
  });

  it('rolls back and rethrows the original error', async () => {
    const { calls, control: c } = control();
    await expect(runInTransaction(c, async () => { throw new Error('insert failed'); })).rejects.toThrow('insert failed');
    expect(calls).toEqual(['begin', 'rollback', 'release(false)']);
  });

  it('keeps the original error when ROLLBACK fails, and discards the connection', async () => {
    const { calls, control: c } = control({ rollback: async () => { throw new Error('connection closed'); } });
    await expect(runInTransaction(c, async () => { throw new Error('insert failed'); })).rejects.toThrow('insert failed');
    expect(calls).toEqual(['begin', 'release(true)']);
  });
});
