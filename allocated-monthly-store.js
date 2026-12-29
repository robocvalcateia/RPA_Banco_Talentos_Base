import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  DATA_FILE,
  normalizeWorkHourClosure,
  normalizeWorkHourEntry,
  openMongoAppStorage,
  readDatabaseCollections
} from './db.js';

const recordsCollection = 'allocatedMonthlyRecords';
const filesCollection = 'allocatedMonthlyFiles';
const localWrites = new Map();

async function readIfExists(filename, encoding) {
  try {
    return await fs.readFile(filename, encoding);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function writeAtomically(filename, value) {
  await fs.mkdir(path.dirname(filename), { recursive: true });
  const temporary = filename + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, value, { mode: 0o600 });
    await fs.rename(temporary, filename);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

function serializeLocalWrite(key, operation) {
  const previous = localWrites.get(key) || Promise.resolve();
  const current = previous.catch(() => {}).then(operation).finally(() => {
    if (localWrites.get(key) === current) localWrites.delete(key);
  });
  localWrites.set(key, current);
  return current;
}

export async function openAllocatedMonthlyStore({
  mongoStorage = openMongoAppStorage,
  directory = path.join(path.dirname(DATA_FILE), 'allocated-monthly')
} = {}) {
  const mongo = await mongoStorage();
  if (mongo) {
    const records = mongo.collection(recordsCollection);
    const files = mongo.collection(filesCollection);
    return {
      getRecord(id) {
        return records.findOne({ _id: id });
      },
      async list(month) {
        return records.find({
          $or: [{ _id: { $regex: '^' + month + ':' } }, { _id: { $regex: '^contracts:' } }]
        }).toArray();
      },
      async save(record, previousRevision) {
        try {
          const result = await records.replaceOne(
            { _id: record._id, revision: previousRevision }, record, { upsert: previousRevision === 0 }
          );
          return result.matchedCount === 1 || result.upsertedCount === 1;
        } catch (error) {
          if (error.code === 11000) return false;
          throw error;
        }
      },
      async putFile(id, bytes) {
        await files.updateOne({ _id: id }, { $setOnInsert: { bytes } }, { upsert: true });
      },
      async getFile(id) {
        const file = await files.findOne({ _id: id }, { promoteBuffers: true });
        return file?.bytes || null;
      },
      async billing(month) {
        const [entries, closures] = await Promise.all([
          mongo.collection('workHours').find({ date: { $gte: month + '-01', $lt: month + '-32' } }).toArray(),
          mongo.collection('workHourClosures').find({ monthYear: month }).toArray()
        ]);
        return {
          workHours: entries.map(normalizeWorkHourEntry),
          workHourClosures: closures.map(normalizeWorkHourClosure)
        };
      }
    };
  }

  const recordsPath = path.join(directory, 'registros');
  const filePath = (id) => path.join(directory, 'originais', id);
  const recordPath = (id) => path.join(recordsPath, id.split(':')[0],
    createHash('sha256').update(id).digest('hex') + '.json');
  return {
    async getRecord(id) {
      return JSON.parse(await readIfExists(recordPath(id), 'utf8'));
    },
    async list(month) {
      async function loadRecords(group) {
        const folder = path.join(recordsPath, group);
        const names = await fs.readdir(folder).catch((error) => {
          if (error.code !== 'ENOENT') throw error;
          return [];
        });
        return Promise.all(names.filter((name) => name.endsWith('.json'))
          .map(async (name) => JSON.parse(await fs.readFile(path.join(folder, name), 'utf8'))));
      }
      return (await Promise.all([loadRecords(month), loadRecords('contracts')])).flat();
    },
    save(record, previousRevision) {
      const filename = recordPath(record._id);
      return serializeLocalWrite(filename, async () => {
        const current = JSON.parse(await readIfExists(filename, 'utf8'));
        if ((current?.revision || 0) !== previousRevision) return false;
        await writeAtomically(filename, JSON.stringify(record));
        return true;
      });
    },
    async putFile(id, bytes) {
      await serializeLocalWrite(filePath(id), async () => {
        const exists = await fs.stat(filePath(id)).then(() => true, (error) => {
          if (error.code !== 'ENOENT') throw error;
          return false;
        });
        if (!exists) await writeAtomically(filePath(id), bytes);
      });
    },
    getFile(id) {
      return readIfExists(filePath(id));
    },
    async billing() {
      const { workHours, workHourClosures } = await readDatabaseCollections(['workHours', 'workHourClosures']);
      return { workHours, workHourClosures };
    }
  };
}
