import { IDatabaseAdapter, InsertOptions, Row } from './base-adapter';
import { insertAndReadBack, ReadBackStore } from './read-back';

type Where = Record<string, unknown>;

/** The parts of a Prisma model delegate (prisma.user, prisma.post, ...) this adapter uses. */
interface PrismaModelDelegate {
  createMany(args: { data: Row[] }): Promise<{ count: number }>;
  findMany(args?: { where?: Where; select?: Record<string, boolean>; orderBy?: Record<string, 'asc' | 'desc'> }): Promise<Row[]>;
  findFirst(args?: { orderBy?: Record<string, 'asc' | 'desc'>; select?: Record<string, boolean> }): Promise<Row | null>;
}

type PrismaTransactionClient = Record<string, unknown>;

/** The parts of a PrismaClient this adapter uses. */
export interface PrismaClientLike {
  $connect(): Promise<void>;
  $disconnect(): Promise<void>;
  $transaction<R>(fn: (tx: PrismaTransactionClient) => Promise<R>, options?: { maxWait?: number; timeout?: number }): Promise<R>;
}

export interface PrismaAdapterOptions {
  /** Interactive transaction timeout per table, in ms. Prisma's own default (5 s) is too short for large tables. Default: 120000. */
  transactionTimeout?: number;
}

function getModel(tx: PrismaTransactionClient, modelName: string): PrismaModelDelegate {
  const model = tx[modelName] as PrismaModelDelegate | undefined;
  if (typeof model?.createMany !== 'function') {
    throw new Error(`Prisma model "${modelName}" not found. Use the client property name as the table key (e.g. "user" for model User).`);
  }
  return model;
}

function prismaStore(model: PrismaModelDelegate, pk: string): ReadBackStore {
  return {
    maxKey: async () => (await model.findFirst({ orderBy: { [pk]: 'desc' }, select: { [pk]: true } }))?.[pk] ?? null,
    allKeys: async () => (await model.findMany({ select: { [pk]: true } })).map(row => row[pk]),
    insert: async rows => { await model.createMany({ data: rows }); },
    rowsWithKeys: keys => model.findMany({ where: { [pk]: { in: keys } } }),
    rowsAfterKey: key => model.findMany({ where: key === null ? {} : { [pk]: { gt: key } }, orderBy: { [pk]: 'asc' } }),
  };
}

/**
 * Turns Prisma's validation error for an unknown primary-key field into a hint about options.pk.
 * Only when the key is not one of the schema's fields; otherwise the schema field itself is the problem.
 */
function explainUnknownKey(error: unknown, modelName: string, pk: string, rows: Row[]): unknown {
  const isUnknownKey = (error as Error).name === 'PrismaClientValidationError' && String((error as Error).message).includes(pk) && !(pk in rows[0]);
  if (!isUnknownKey) return error;
  return new Error(`Prisma model "${modelName}" has no field "${pk}". Set options.pk to the Prisma field name of its primary key, e.g. { "options": { "pk": "userId" } }.`, { cause: error });
}

/** An adapter that inserts through a PrismaClient. Table keys in the schema are Prisma model client names. */
export class PrismaAdapter implements IDatabaseAdapter<PrismaClientLike> {
  private prisma?: PrismaClientLike;
  private readonly transactionTimeout: number;

  constructor(options: PrismaAdapterOptions = {}) {
    this.transactionTimeout = options.transactionTimeout ?? 120_000;
  }

  public async connect(prismaClient: PrismaClientLike): Promise<void> {
    this.prisma = prismaClient;
    await this.prisma.$connect();
  }

  public async insert(modelName: string, rows: Row[], options: InsertOptions = {}): Promise<Row[]> {
    if (rows.length === 0) return [];
    if (!this.prisma) throw new Error('PrismaAdapter.insert called before connect.');
    const pk = options.pk ?? 'id';
    try {
      return await this.prisma.$transaction(
        tx => insertAndReadBack(prismaStore(getModel(tx, modelName), pk), modelName, rows, options),
        { timeout: this.transactionTimeout, maxWait: this.transactionTimeout }
      );
    } catch (error) {
      throw explainUnknownKey(error, modelName, pk, rows);
    }
  }

  public async disconnect(): Promise<void> {
    await this.prisma?.$disconnect();
  }
}
