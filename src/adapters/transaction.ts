/** How one driver begins, ends and gives back a transaction's connection. */
export interface TransactionControl {
  begin(): Promise<unknown>;
  commit(): Promise<unknown>;
  rollback(): Promise<unknown>;
  /** `broken` is true when the connection cannot be trusted and must not go back to the pool. */
  release(broken: boolean): void;
}

/**
 * Runs `work` in a transaction. On failure the original error is rethrown even
 * if ROLLBACK fails too; that only means the connection is gone, so it is
 * discarded instead of returned to the pool.
 */
export async function runInTransaction<T>(control: TransactionControl, work: () => Promise<T>): Promise<T> {
  let broken = false;
  try {
    await control.begin();
    const result = await work();
    await control.commit();
    return result;
  } catch (error) {
    broken = await control.rollback().then(() => false, () => true);
    throw error;
  } finally {
    control.release(broken);
  }
}
