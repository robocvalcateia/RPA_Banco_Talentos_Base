import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { DATA_FILE, openMongoAppStorage } from './db.js';

const portfolioId = 'commercial';
const writes = new Map();

export function emptyCrm() {
  return { revision: 0, accounts: [], bulletins: [], settings: { name: '', start: '', end: '', goals: {} }, imports: [] };
}

async function readLocal(filename) {
  try {
    return await fs.readFile(filename);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function serializeWrite(filename, fn) {
  const pending = (writes.get(filename) ?? Promise.resolve()).catch(() => {}).then(fn).finally(() => {
    if (writes.get(filename) === pending) writes.delete(filename);
  });
  writes.set(filename, pending);
  return pending;
}

async function writeAtomically(filename, content) {
  await fs.mkdir(path.dirname(filename), { recursive: true });
  const temporary = filename + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, content, { mode: 0o600 });
    await fs.rename(temporary, filename);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

export async function openCrmStore({ mongoStorage = openMongoAppStorage, directory = path.join(path.dirname(DATA_FILE), 'crm') } = {}) {
  const mongo = await mongoStorage();
  if (mongo) {
    const portfolios = mongo.collection('crmPortfolios');
    const files = mongo.collection('crmFiles');
    return {
      async read() {
        const { _id, ...data } = await portfolios.findOne({ _id: portfolioId }) ?? emptyCrm();
        return data;
      },
      async save(data, revision) {
        try {
          const result = await portfolios.replaceOne(
            { _id: portfolioId, revision }, { _id: portfolioId, ...data }, { upsert: revision === 0 }
          );
          return result.matchedCount === 1 || result.upsertedCount === 1;
        } catch (error) {
          if (error.code === 11000) return false;
          throw error;
        }
      },
      putFile(id, bytes) {
        return files.updateOne({ _id: id }, { $setOnInsert: { bytes } }, { upsert: true });
      },
      deleteFile(id) {
        return files.deleteOne({ _id: id });
      },
      async getFile(id) {
        const result = await files.findOne({ _id: id }, { promoteBuffers: true });
        return result?.bytes ?? null;
      }
    };
  }

  const filename = path.join(directory, 'portfolio.json');
  const filePath = (id) => {
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Identificador de documento inválido.');
    return path.join(directory, 'files', id);
  };
  async function read() {
    const content = await readLocal(filename);
    return content ? JSON.parse(content) : emptyCrm();
  }
  return {
    read,
    save(data, revision) {
      return serializeWrite(filename, async () => {
        if ((await read()).revision !== revision) return false;
        await writeAtomically(filename, JSON.stringify(data));
        return true;
      });
    },
    putFile(id, bytes) {
      return writeAtomically(filePath(id), bytes);
    },
    deleteFile(id) {
      return fs.rm(filePath(id), { force: true });
    },
    getFile(id) {
      return readLocal(filePath(id));
    }
  };
}
