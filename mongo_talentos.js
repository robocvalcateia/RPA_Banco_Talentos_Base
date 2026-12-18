import { normalizeCurriculum } from './db.js';
import { curriculumCatalogEntry, curriculumListEntry, pageCurriculums } from './workspace-bootstrap.js';
import { sanitizeUnicodeValue } from './text-utils.js';

let mongoClient = null;
let mongoClientUrl = '';
let MongoClientCtor = null;
let ObjectIdCtor = null;
let GridFSBucketCtor = null;

async function loadMongoDriver() {
  if (MongoClientCtor && ObjectIdCtor && GridFSBucketCtor) {
    return { MongoClient: MongoClientCtor, ObjectId: ObjectIdCtor, GridFSBucket: GridFSBucketCtor };
  }
  try {
    const driver = await import('mongodb');
    MongoClientCtor = driver.MongoClient;
    ObjectIdCtor = driver.ObjectId;
    GridFSBucketCtor = driver.GridFSBucket;
    return { MongoClient: MongoClientCtor, ObjectId: ObjectIdCtor, GridFSBucket: GridFSBucketCtor };
  } catch {
    throw new Error('Dependencia mongodb nao instalada. Rode npm install antes de usar MONGODB_URL.');
  }
}

function readMongoConfig(env = process.env) {
  const collectionName = env.MONGODB_CURRICULUM_COLLECTION || 'curriculums';
  const legacyCollectionName = env.MONGODB_LEGACY_CURRICULUM_COLLECTION || env.MONGODB_COLLECTION || 'candidatos';
  return {
    url: env.MONGODB_URL || env.MONGODB_URI || '',
    dbName: env.MONGODB_DB || 'Banco_de_Talentos',
    collectionName,
    legacyCollectionName: legacyCollectionName === collectionName ? '' : legacyCollectionName,
    originalFilesBucket: env.MONGODB_ORIGINAL_FILES_BUCKET || 'candidate_original_files',
    limit: Math.max(1, Math.min(Number(env.MONGODB_CURRICULUM_LIMIT || 5000), 20000))
  };
}

export const CURRICULUM_BOOTSTRAP_PROJECTION = {
  _id: 1,
  id: 1,
  id_controle: 1,
  idControle: 1,
  nome: 1,
  name: 1,
  email: 1,
  telefone: 1,
  phone: 1,
  endereco: 1,
  nacionalidade: 1,
  estado_civil: 1,
  idade: 1,
  linkedin: 1,
  skills: 1,
  Skil: 1,
  formacao_academica: 1,
  Formacao_Academica: 1,
  nivel_ingles: 1,
  Nivel_Idioma_Ingles: 1,
  nivel_espanhol: 1,
  Nivel_Idioma_Espanhol: 1,
  cursos_certificacoes: 1,
  Cursos_Certificacoes: 1,
  conhecimento_tecnico: 1,
  Conhecimento_Tecnico: 1,
  experiencia_profissional: 1,
  Experiencia_Profissional: 1,
  hash_documento: 1,
  fonte: 1,
  data_criacao: 1,
  data_atualizacao: 1,
  data_origem: 1,
  data_nascimento: 1,
  cargo_alvo: 1,
  observacoes_entrevista: 1,
  feedback_entrevista_ingles: 1,
  disponibilidade_viagem: 1,
  experiencias: 1,
  experiences: 1,
  atividades: 1,
  atividades_exercidas: 1,
  atividadesExercidas: 1,
  empresas: 1,
  projetos: 1,
  tecnologias: 1,
  blackflag: 1,
  blackFlag: 1,
  black_flag: 1,
  blacklist: 1,
  blackList: 1,
  black_list: 1,
  blackflagObservation: 1,
  blackFlagObservation: 1,
  blackflag_observation: 1,
  blacklistObservation: 1,
  blackListObservation: 1,
  blacklist_observation: 1,
  tem_arquivo_original: 1,
  arquivo_original_atualizado_em: 1,
  cv_quality_status: 1,
  cv_quality_issues: 1,
  cv_quality_warnings: 1,
  cv_quality_metrics: 1
};

const CURRICULUM_IDENTITY_FIELDS = ['id', 'id_controle', 'idControle', 'nome', 'name', 'email', 'telefone', 'phone', 'linkedin'];
const CURRICULUM_IDENTITY_PROJECTION = Object.fromEntries(CURRICULUM_IDENTITY_FIELDS.map((field) => [field, 1]));

const CURRICULUM_CATALOG_PROJECTION = Object.fromEntries([
  ...CURRICULUM_IDENTITY_FIELDS,
  'blackflag', 'blackFlag', 'black_flag', 'blacklist', 'blackList', 'black_list', 'blackflagObservation',
  'blackFlagObservation', 'blackflag_observation', 'blacklistObservation', 'blackListObservation', 'blacklist_observation'
].map((field) => [field, 1]));

export function isMongoTalentosConfigured(env = process.env) {
  const config = readMongoConfig(env);
  return Boolean(config.url && config.dbName && config.collectionName);
}

async function getMongoClient(config = readMongoConfig()) {
  if (mongoClient && mongoClientUrl === config.url) {
    return mongoClient;
  }

  if (mongoClient) {
    await mongoClient.close().catch(() => null);
  }

  const { MongoClient } = await loadMongoDriver();
  mongoClient = new MongoClient(config.url, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    socketTimeoutMS: 30000
  });
  await mongoClient.connect();
  await mongoClient.db('admin').command({ ping: 1 });
  mongoClientUrl = config.url;
  return mongoClient;
}

function dateToString(value) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function normalizeMongoId(value) {
  if (!value) return '';
  if (ObjectIdCtor && value instanceof ObjectIdCtor) return value.toHexString();
  if (typeof value === 'object' && value.$oid) return String(value.$oid);
  return String(value);
}

const TECHNICAL_SEARCH_KEYS = new Set([
  '_id',
  'id',
  'id_controle',
  'idcontrole',
  'mongoid',
  'legacymongoid',
  'legacy_candidato_id',
  'legacy_id_controle',
  'hash_documento',
  'document_hash',
  'fonte',
  'source',
  'data',
  'data_criacao',
  'data_atualizacao',
  'data_origem',
  'arquivo_original_atualizado_em',
  'tem_arquivo_original',
  'cv_quality_status',
  'cv_quality_issues',
  'cv_quality_warnings',
  'cv_quality_metrics'
]);

function normalizeSearchKey(key = '') {
  return String(key)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function isTechnicalSearchKey(key = '') {
  return TECHNICAL_SEARCH_KEYS.has(normalizeSearchKey(key));
}

function removeTechnicalSearchNoise(value = '') {
  return String(value || '')
    .replace(/\b[a-f0-9]{40,128}\b/gi, '')
    .replace(/\b[a-f0-9]{24}\b/gi, '')
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, '')
    .replace(/\b(?:hash_documento|document_hash|id_controle|data_criacao|data_atualizacao|data_origem)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function searchableTextFromValue(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return '';

  if (Array.isArray(value)) {
    return value.map((item) => searchableTextFromValue(item, seen)).filter(Boolean).join(' ');
  }

  if (typeof value === 'object') {
    if (seen.has(value)) return '';
    seen.add(value);

    return Object.entries(value)
      .filter(([key]) => !isTechnicalSearchKey(key))
      .map(([, item]) => searchableTextFromValue(item, seen))
      .filter(Boolean)
      .join(' ');
  }

  return removeTechnicalSearchNoise(value);
}

function mongoCurriculumIdentifiers(doc) {
  const mongoId = normalizeMongoId(doc._id);
  const idControle = String(doc.id_controle ?? doc.idControle ?? '').trim();
  const id = idControle || (mongoId ? `mongo_${mongoId}` : '');
  return { id, mongoId, id_controle: idControle || id };
}

export function mongoCandidateToCurriculum(doc = {}, { includeSearchText = true } = {}) {
  const { _id, ...documentFields } = doc;

  return normalizeCurriculum({
    ...documentFields,
    ...mongoCurriculumIdentifiers(doc),
    nome: doc.nome,
    email: doc.email,
    telefone: doc.telefone,
    endereco: doc.endereco,
    nacionalidade: doc.nacionalidade,
    estado_civil: doc.estado_civil,
    idade: doc.idade,
    linkedin: doc.linkedin,
    cargo_atual: doc.cargo_atual || doc.currentTitle,
    texto_integral_original: doc.texto_integral_original || doc.texto_integral,
    skills: doc.skills ?? doc.Skil,
    formacao_academica: doc.formacao_academica ?? doc.Formacao_Academica,
    nivel_ingles: doc.nivel_ingles ?? doc.Nivel_Idioma_Ingles,
    nivel_espanhol: doc.nivel_espanhol ?? doc.Nivel_Idioma_Espanhol,
    cursos_certificacoes: doc.cursos_certificacoes ?? doc.Cursos_Certificacoes,
    conhecimento_tecnico: doc.conhecimento_tecnico ?? doc.Conhecimento_Tecnico,
    experiencia_profissional: doc.experiencia_profissional ?? doc.Experiencia_Profissional,
    hash_documento: doc.hash_documento,
    fonte: doc.fonte || 'email',
    data_criacao: dateToString(doc.data_criacao),
    data_atualizacao: dateToString(doc.data_atualizacao),
    data_origem: dateToString(doc.data_origem),
    versoes: Array.isArray(doc.versoes) ? doc.versoes : [],
    experiencias: doc.experiencias,
    experiences: doc.experiences,
    atividades: doc.atividades,
    atividades_exercidas: doc.atividades_exercidas ?? doc.atividadesExercidas,
    empresas: doc.empresas,
    projetos: doc.projetos,
    tecnologias: doc.tecnologias,
    search_text: doc.search_text ?? doc.texto_pesquisa,
    search_text_all: includeSearchText ? searchableTextFromValue(doc) : '',
    data_nascimento: dateToString(doc.data_nascimento),
    cargo_alvo: doc.cargo_alvo,
    observacoes_entrevista: doc.observacoes_entrevista,
    feedback_entrevista_ingles: doc.feedback_entrevista_ingles,
    disponibilidade_viagem: doc.disponibilidade_viagem
  });
}

export async function getMongoTalentosCollection() {
  const config = readMongoConfig();
  const client = await getMongoClient(config);
  const db = client.db(config.dbName);
  const target = db.collection(config.collectionName);

  if (!config.legacyCollectionName) {
    return target;
  }

  const options = { projection: { _id: 1 } };
  if (await target.findOne({}, options)) return target;
  const legacy = db.collection(config.legacyCollectionName);
  return await legacy.findOne({}, options) ? legacy : target;
}

export async function getCurriculumsFromMongo({ all = false } = {}) {
  const config = readMongoConfig();
  const collection = await getMongoTalentosCollection();

  const docs = await collection
    .find({}, {
      projection: CURRICULUM_BOOTSTRAP_PROJECTION,
      limit: all ? 0 : config.limit
    })
    .toArray();

  const total = await collection.countDocuments({});
  const curriculums = docs
    .map(mongoCandidateToCurriculum)
    .sort((left, right) => {
      const leftDate = new Date(left.data_atualizacao || left.data_criacao || 0).getTime();
      const rightDate = new Date(right.data_atualizacao || right.data_criacao || 0).getTime();
      if (rightDate !== leftDate) return rightDate - leftDate;
      return String(right.mongoId || right.id || '').localeCompare(String(left.mongoId || left.id || ''));
    });

  return {
    source: 'mongodb',
    total,
    limit: config.limit,
    curriculums
  };
}

export async function getCurriculumCatalogFromMongo() {
  const collection = await getMongoTalentosCollection();
  const cursor = collection.find({}, { projection: CURRICULUM_CATALOG_PROJECTION, batchSize: 80 });
  const curriculums = [];
  for await (const doc of cursor) {
    curriculums.push(curriculumCatalogEntry(mongoCandidateToCurriculum(doc, { includeSearchText: false })));
  }
  return curriculums;
}

async function searchMongoCurriculumIdentities(collection, filters) {
  const cursor = collection.find({}, { projection: CURRICULUM_IDENTITY_PROJECTION, sort: { _id: 1 }, batchSize: 192 });
  async function* readIdentities() {
    for await (const doc of cursor) {
      yield {
        _id: doc._id,
        ...mongoCurriculumIdentifiers(doc),
        nome: String(doc.nome ?? doc.name ?? '').trim(),
        email: String(doc.email ?? '').trim(),
        telefone: String(doc.telefone ?? doc.phone ?? '').trim(),
        linkedin: String(doc.linkedin ?? '').trim()
      };
    }
  }

  let page;
  try {
    page = await pageCurriculums(readIdentities(), filters, (row) => row._id);
  } finally {
    await cursor.close();
  }
  if (!page.items.length) return page;

  const docs = await collection.find({ _id: { $in: page.items } }, {
    projection: CURRICULUM_BOOTSTRAP_PROJECTION,
    batchSize: 16
  }).toArray();
  const byId = new Map(docs.map((doc) => [normalizeMongoId(doc._id), doc]));
  const items = [];
  for (const id of page.items) {
    const doc = byId.get(normalizeMongoId(id));
    if (doc) items.push(curriculumListEntry(mongoCandidateToCurriculum(doc, { includeSearchText: false })));
  }
  return { ...page, items };
}

export async function searchCurriculumsFromMongo(filters, getCollection = getMongoTalentosCollection) {
  const collection = await getCollection();
  if (!filters.skills) return searchMongoCurriculumIdentities(collection, filters);

  const projection = { ...CURRICULUM_BOOTSTRAP_PROJECTION, texto_integral_original: 1, texto_integral: 1,
    search_text: 1, texto_pesquisa: 1, cargo_atual: 1, currentTitle: 1 };
  const cursor = collection.find({}, { projection, sort: { _id: 1 }, batchSize: 16 });
  async function* readCurriculums() {
    for await (const doc of cursor) yield mongoCandidateToCurriculum(doc, { includeSearchText: false });
  }
  try {
    return await pageCurriculums(readCurriculums(), filters);
  } finally {
    await cursor.close();
  }
}

export async function listMongoCurriculumDates() {
  const collection = await getMongoTalentosCollection();
  const projection = { _id: 1, id_controle: 1, idControle: 1, data_criacao: 1, data_atualizacao: 1, data_origem: 1 };
  const entries = [];
  for await (const doc of collection.find({}, { projection, batchSize: 192 })) {
    entries.push({
      ...mongoCurriculumIdentifiers(doc),
      data_criacao: dateToString(doc.data_criacao),
      data_atualizacao: dateToString(doc.data_atualizacao),
      data_origem: dateToString(doc.data_origem)
    });
  }
  return entries;
}

export async function getMongoTalentStats({ totalOnly = false } = {}) {
  const collection = await getMongoTalentosCollection();
  if (totalOnly) return { total_candidatos: await collection.countDocuments({}, { hint: '_id_' }) };
  const [total, email, whatsapp, comEmail, comTelefone] = await Promise.all([
    collection.countDocuments({}),
    collection.countDocuments({ fonte: 'email' }),
    collection.countDocuments({ fonte: 'whatsapp' }),
    collection.countDocuments({ email: { $nin: ['', null] } }),
    collection.countDocuments({ telefone: { $nin: ['', null] } })
  ]);

  return {
    total_candidatos: total,
    origem_email: email,
    origem_whatsapp: whatsapp,
    com_email: comEmail,
    com_telefone: comTelefone
  };
}

const LEGACY_SYNC_IDENTITY_FIELDS = ['hash_documento', 'email', 'id_controle', 'telefone', 'linkedin'];

function normalizeLegacySyncIdentityValue(field, value) {
  const text = String(value || '').trim();
  return field === 'email' ? text.toLowerCase() : text;
}

function buildLegacySyncIdentityQueries(doc = {}) {
  const or = [];
  for (const field of LEGACY_SYNC_IDENTITY_FIELDS) {
    const value = normalizeLegacySyncIdentityValue(field, doc[field]);
    if (value) or.push({ [field]: value });
  }

  return or;
}

function buildLegacySyncQuery(doc = {}) {
  const or = buildLegacySyncIdentityQueries(doc);

  return or.length ? { $or: or } : null;
}

async function findLegacySyncTarget(collection, doc = {}) {
  for (const query of buildLegacySyncIdentityQueries(doc)) {
    const existing = await collection.findOne(query);
    if (existing) return existing;
  }

  return null;
}

function normalizeLegacySyncPayload(payload = {}) {
  const payloadToSave = sanitizeUnicodeValue({ ...payload });
  for (const field of ['email', 'telefone', 'linkedin', 'hash_documento']) {
    const value = normalizeLegacySyncIdentityValue(field, payloadToSave[field]);
    if (value) {
      payloadToSave[field] = value;
    } else {
      delete payloadToSave[field];
    }
  }
  return payloadToSave;
}

function prepareLegacySyncUpdatePayload(payload = {}, existing = {}, now = new Date().toISOString()) {
  const payloadToSave = normalizeLegacySyncPayload(payload);
  payloadToSave.id_controle = existing.id_controle || payloadToSave.id_controle || existing.id || '';
  payloadToSave.id = existing.id || payloadToSave.id_controle || payloadToSave.id || '';
  payloadToSave.data_criacao = existing.data_criacao || payloadToSave.data_criacao || now;
  payloadToSave.data_atualizacao = payloadToSave.data_atualizacao || now;
  return payloadToSave;
}

function sameMongoDocumentId(left, right) {
  return normalizeMongoId(left) === normalizeMongoId(right);
}

async function removeConflictingLegacyIdentityFields(collection, payload = {}, currentId = '') {
  const removed = [];

  for (const field of LEGACY_SYNC_IDENTITY_FIELDS) {
    const value = normalizeLegacySyncIdentityValue(field, payload[field]);
    if (!value) continue;

    const conflicting = await collection.findOne({ [field]: value });
    if (conflicting && !sameMongoDocumentId(conflicting._id, currentId)) {
      delete payload[field];
      removed.push(field);
    }
  }

  return removed;
}

function duplicateKeyQueryFromError(error = {}) {
  const keyValue = error?.keyValue && typeof error.keyValue === 'object' ? error.keyValue : null;
  if (!keyValue) return null;

  const query = {};
  for (const [field, rawValue] of Object.entries(keyValue)) {
    const value = normalizeLegacySyncIdentityValue(field, rawValue);
    if (!value) return null;
    query[field] = value;
  }

  return Object.keys(query).length ? query : null;
}

async function findDuplicateKeyTarget(collection, error) {
  const query = duplicateKeyQueryFromError(error);
  return query ? collection.findOne(query) : null;
}

async function writeLegacySyncUpdate(collection, existing, payload) {
  const payloadToSave = prepareLegacySyncUpdatePayload(payload, existing);
  const removed = await removeConflictingLegacyIdentityFields(collection, payloadToSave, existing._id);

  try {
    await collection.updateOne(
      { _id: existing._id },
      { $set: payloadToSave }
    );
    return { updated: true, conflicts: removed };
  } catch (error) {
    if (error?.code !== 11000) throw error;

    const retryPayload = { ...payloadToSave };
    const retryRemoved = await removeConflictingLegacyIdentityFields(collection, retryPayload, existing._id);
    if (!retryRemoved.length) throw error;

    await collection.updateOne(
      { _id: existing._id },
      { $set: retryPayload }
    );
    return { updated: true, conflicts: [...removed, ...retryRemoved] };
  }
}

async function recoverLegacySyncDuplicate(collection, payload = {}, error = null) {
  const existing = await findDuplicateKeyTarget(collection, error) || await findLegacySyncTarget(collection, payload);
  if (!existing) return { updated: false, conflicts: [] };

  return writeLegacySyncUpdate(collection, existing, payload);
}

function legacyCandidateDocumentToCurriculumDoc(doc = {}) {
  const curriculum = mongoCandidateToCurriculum(doc);
  const { _id, ...rawFields } = doc;
  const legacyMongoId = normalizeMongoId(_id);

  return {
    ...rawFields,
    ...curriculum,
    mongoId: curriculum.mongoId || legacyMongoId,
    legacy_candidato_id: legacyMongoId,
    legacy_id_controle: String(doc.id_controle || doc.idControle || '').trim(),
    fonte: curriculum.fonte || doc.fonte || 'email',
    search_text_all: curriculum.search_text_all || searchableTextFromValue(doc)
  };
}

export async function syncLegacyCandidatesIntoCurriculums() {
  const config = readMongoConfig();

  if (!config.legacyCollectionName || config.legacyCollectionName === config.collectionName) {
    return {
      changed: false,
      sourceName: config.legacyCollectionName || config.collectionName,
      targetName: config.collectionName,
      sourceTotal: 0,
      inserted: 0,
      updated: 0,
      skipped: 0,
      message: 'Collection legada ja aponta para curriculums.'
    };
  }

  const client = await getMongoClient(config);
  const db = client.db(config.dbName);
  const source = db.collection(config.legacyCollectionName);
  const target = db.collection(config.collectionName);
  const sourceTotal = await source.countDocuments({}).catch(() => 0);

  if (!sourceTotal) {
    return {
      changed: false,
      sourceName: config.legacyCollectionName,
      targetName: config.collectionName,
      sourceTotal,
      inserted: 0,
      updated: 0,
      skipped: 0,
      message: 'Nenhum candidato legado para sincronizar.'
    };
  }

  let inserted = 0;
  const insertedIdentifiers = [];
  let updated = 0;
  let skipped = 0;
  let conflicts = 0;
  const cursor = source.find({});

  for await (const legacyDoc of cursor) {
    const payload = legacyCandidateDocumentToCurriculumDoc(legacyDoc);
    if (!payload.nome && !payload.email && !payload.telefone) {
      skipped += 1;
      continue;
    }

    const query = buildLegacySyncQuery(payload);
    const existing = query ? await findLegacySyncTarget(target, payload) : null;
    const now = new Date().toISOString();

    if (existing) {
      const result = await writeLegacySyncUpdate(target, existing, payload);
      conflicts += result.conflicts.length;
      updated += 1;
      continue;
    }

    const payloadToSave = normalizeLegacySyncPayload(payload);
    payloadToSave.id_controle = String(await getNextIdControle(target));
    payloadToSave.id = payloadToSave.id_controle;
    payloadToSave.data_criacao = payloadToSave.data_criacao || now;
    payloadToSave.data_atualizacao = payloadToSave.data_atualizacao || now;

    try {
      const insertResult = await target.insertOne(payloadToSave);
      inserted += 1;
      insertedIdentifiers.push(String(payloadToSave.id_controle || insertResult.insertedId || '').trim());
    } catch (error) {
      if (error?.code === 11000) {
        const result = await recoverLegacySyncDuplicate(target, payloadToSave, error);
        if (result.updated) {
          conflicts += result.conflicts.length;
          updated += 1;
        } else {
          skipped += 1;
        }
        continue;
      }
      throw error;
    }
  }

  return {
    changed: inserted > 0 || updated > 0,
    sourceName: config.legacyCollectionName,
    targetName: config.collectionName,
    sourceTotal,
    inserted,
    insertedIdentifiers,
    updated,
    skipped,
    conflicts,
    message: `Sincronizacao legado -> curriculums: ${inserted} novo(s), ${updated} atualizado(s), ${skipped} ignorado(s), ${conflicts} conflito(s) de identificador tratado(s).`
  };
}

export const __mongoTalentosTest = {
  buildLegacySyncQuery,
  findLegacySyncTarget,
  normalizeLegacySyncPayload,
  removeConflictingLegacyIdentityFields,
  writeLegacySyncUpdate,
  curriculumPayloadToMongoUpdate,
  buildCandidateIdentifierQueries,
  findCurriculumDocumentByIdentifier,
  duplicateKeyQueryFromError,
  selectedCandidateToMongoPayload,
  searchableTextFromValue,
  normalizeOriginalFileLookupText,
  originalFileNameFallbackQuery,
  originalFileMatchesCandidate
};

function buildCandidateIdentifierQueries(identifier) {
  const value = String(identifier || '').trim();
  if (!value) return [];

  const queries = [];
  const cleanMongoId = value.replace(/^mongo_/, '');
  if (ObjectIdCtor && /^[0-9a-fA-F]{24}$/.test(cleanMongoId)) {
    try {
      queries.push({ _id: new ObjectIdCtor(cleanMongoId) });
    } catch {
      // Ignore invalid ObjectId conversion.
    }
  }

  queries.push({ id_controle: value });
  queries.push({ idControle: value });
  queries.push({ id: value });
  queries.push({ legacy_candidato_id: cleanMongoId });
  return queries;
}

async function findCurriculumDocumentByIdentifier(collection, identifier, options = undefined) {
  const queries = buildCandidateIdentifierQueries(identifier);
  for (const query of queries) {
    const doc = await collection.findOne(query, options);
    if (doc) return doc;
  }
  return null;
}

export async function getCurriculumFromMongo(identifier, options) {
  await loadMongoDriver();
  const collection = await getMongoTalentosCollection();

  const doc = await findCurriculumDocumentByIdentifier(collection, identifier, options);
  return doc ? mongoCandidateToCurriculum(doc) : null;
}

function objectIdFromString(value) {
  const text = String(value || '').trim();
  if (!ObjectIdCtor || !/^[0-9a-fA-F]{24}$/.test(text)) return null;
  try {
    return new ObjectIdCtor(text);
  } catch {
    return null;
  }
}

function originalFileIdsFromCurriculum(doc = {}) {
  return (Array.isArray(doc.arquivos_originais) ? doc.arquivos_originais : [])
    .map((item) => objectIdFromString(item?.file_id || item?.fileId || item))
    .filter(Boolean);
}

function escapedExactRegex(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
}

function normalizeOriginalFileLookupText(value) {
  return sanitizeUnicodeValue(String(value || ''))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function accentInsensitiveTokenRegex(token) {
  const characterMap = {
    a: '[aàáâãäå]',
    c: '[cç]',
    e: '[eèéêë]',
    i: '[iìíîï]',
    n: '[nñ]',
    o: '[oòóôõö]',
    u: '[uùúûü]',
    y: '[yýÿ]'
  };
  const escaped = String(token || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(escaped.replace(/[aceinouy]/gi, (char) => characterMap[char.toLowerCase()] || char), 'i');
}

function originalFileNameFallbackQuery(name) {
  const tokens = normalizeOriginalFileLookupText(name)
    .split(' ')
    .filter((token) => token.length >= 3);
  if (!tokens.length) return null;

  const selectedTokens = [...new Set(tokens.length > 2 ? [tokens[0], tokens[tokens.length - 1]] : tokens)];
  const fields = ['metadata.candidate_name', 'metadata.original_filename', 'filename'];
  return {
    $or: fields.map((field) => ({
      $and: selectedTokens.map((token) => ({ [field]: accentInsensitiveTokenRegex(token) }))
    }))
  };
}

function originalFileMatchesCandidate(fileDoc, candidateName) {
  const targetTokens = normalizeOriginalFileLookupText(candidateName)
    .split(' ')
    .filter((token) => token.length >= 3);
  if (!targetTokens.length) return false;

  const haystack = normalizeOriginalFileLookupText([
    fileDoc?.metadata?.candidate_name,
    fileDoc?.metadata?.original_filename,
    fileDoc?.filename
  ].filter(Boolean).join(' '));
  return targetTokens.every((token) => haystack.includes(token));
}

export async function getOriginalCurriculumFileFromMongo(identifier) {
  const { GridFSBucket } = await loadMongoDriver();
  const config = readMongoConfig();
  const client = await getMongoClient(config);
  const db = client.db(config.dbName);
  const collection = await getMongoTalentosCollection();

  const doc = await findCurriculumDocumentByIdentifier(collection, identifier, {
    projection: {
      _id: 1,
      id: 1,
      id_controle: 1,
      nome: 1,
      hash_documento: 1,
      arquivos_originais: 1,
      tem_arquivo_original: 1
    }
  });
  if (!doc) return null;

  const filesCollection = db.collection(`${config.originalFilesBucket}.files`);
  const fileIds = originalFileIdsFromCurriculum(doc);
  const candidateIds = [
    normalizeMongoId(doc._id),
    doc.id_controle,
    doc.id
  ].map((value) => String(value || '').trim()).filter(Boolean);
  const ownedOrUnassigned = { 'metadata.candidate_id': { $in: [...candidateIds, null, ''] } };
  const sourceOrder = { 'metadata.email_date': -1, uploadDate: -1 };
  let fileDoc = null;

  // Re-linking a historical attachment must never make it the current CV.
  if (doc.hash_documento) {
    fileDoc = await filesCollection.findOne({
      ...ownedOrUnassigned,
      'metadata.document_hash': String(doc.hash_documento).trim()
    });
  }

  if (!fileDoc && fileIds.length) {
    fileDoc = await filesCollection
      .find({ ...ownedOrUnassigned, _id: { $in: fileIds } })
      .sort(sourceOrder)
      .limit(1)
      .next();
  }

  if (!fileDoc) {
    const or = [];
    if (candidateIds.length) or.push({ 'metadata.candidate_id': { $in: candidateIds } });
    const exactNameRegex = escapedExactRegex(doc.nome);
    if (exactNameRegex) or.push({ 'metadata.candidate_name': exactNameRegex });
    if (or.length) {
      fileDoc = await filesCollection
        .find({ ...ownedOrUnassigned, $or: or })
        .sort(sourceOrder)
        .limit(1)
        .next();
    }
  }

  if (!fileDoc && doc.nome) {
    const fallbackQuery = originalFileNameFallbackQuery(doc.nome);
    if (fallbackQuery) {
      const candidates = await filesCollection
        .find({ ...ownedOrUnassigned, ...fallbackQuery })
        .sort(sourceOrder)
        .limit(25)
        .toArray();
      fileDoc = candidates.find((candidateFile) => originalFileMatchesCandidate(candidateFile, doc.nome)) || null;
    }
  }

  if (!fileDoc) return null;

  const bucket = new GridFSBucket(db, { bucketName: config.originalFilesBucket });
  return {
    filename: fileDoc.filename || fileDoc.metadata?.original_filename || `${doc.nome || 'curriculo'}-original`,
    contentType: fileDoc.contentType || fileDoc.metadata?.contentType || 'application/octet-stream',
    length: fileDoc.length,
    stream: bucket.openDownloadStream(fileDoc._id)
  };
}

function curriculumPayloadToMongoUpdate(payload = {}) {
  const stringFields = [
    'id_controle',
    'nome',
    'email',
    'telefone',
    'endereco',
    'nacionalidade',
    'estado_civil',
    'idade',
    'linkedin',
    'skills',
    'formacao_academica',
    'nivel_ingles',
    'nivel_espanhol',
    'cursos_certificacoes',
    'conhecimento_tecnico',
    'experiencia_profissional',
    'fonte',
    'data_nascimento',
    'cargo_alvo',
    'observacoes_entrevista',
    'feedback_entrevista_ingles',
    'disponibilidade_viagem',
    'hash_documento',
    'search_text',
    'search_text_all',
    'texto_pesquisa',
    'texto_pesquisavel',
    'texto_integral_original',
    'cv_quality_status'
  ];
  const passthroughFields = [
    'versoes',
    'experiencias',
    'experiences',
    'atividades',
    'atividades_exercidas',
    'empresas',
    'projetos',
    'tecnologias',
    'cv_quality_issues',
    'cv_quality_warnings',
    'cv_quality_metrics'
  ];

  const update = {};
  for (const field of stringFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      const value = String(payload[field] ?? '').trim();
      if (field === 'hash_documento' && !value) continue;
      update[field] = value;
    }
  }
  for (const field of passthroughFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      update[field] = payload[field];
    }
  }

  update.data_atualizacao = new Date().toISOString();
  return update;
}

async function getMongoTalentosCollectionsForWrite() {
  const config = readMongoConfig();
  const client = await getMongoClient(config);
  const db = client.db(config.dbName);
  const collections = [db.collection(config.collectionName)];
  if (config.legacyCollectionName) {
    collections.push(db.collection(config.legacyCollectionName));
  }
  return collections;
}

export async function updateCurriculumInMongo(identifier, payload = {}) {
  await loadMongoDriver();
  const collections = await getMongoTalentosCollectionsForWrite();

  const update = curriculumPayloadToMongoUpdate(payload);
  if (!update.nome) {
    throw new Error('Informe o nome do candidato.');
  }

  let updatedDoc = null;
  for (const collection of collections) {
    const existing = await findCurriculumDocumentByIdentifier(collection, identifier);
    if (!existing) continue;
    const result = await collection.findOneAndUpdate(
      { _id: existing._id },
      { $set: update },
      { returnDocument: 'after' }
    );
    updatedDoc = result?.value || result || updatedDoc;
  }

  return updatedDoc ? mongoCandidateToCurriculum(updatedDoc) : null;
}

export async function deleteCurriculumFromMongo(identifier) {
  await loadMongoDriver();
  const collection = await getMongoTalentosCollection();

  const existing = await findCurriculumDocumentByIdentifier(collection, identifier);
  if (!existing) return null;

  const result = await collection.findOneAndDelete({ _id: existing._id });
  const doc = result?.value || result;
  return doc ? mongoCandidateToCurriculum(doc) : null;
}

export async function createCurriculumInMongo(payload = {}) {
  await loadMongoDriver();
  const collection = await getMongoTalentosCollection();
  const doc = curriculumPayloadToMongoUpdate(payload);

  if (!doc.nome) {
    throw new Error('Informe o nome do candidato.');
  }

  const duplicateChecks = [];
  if (doc.email) duplicateChecks.push({ email: doc.email });
  if (doc.id_controle) duplicateChecks.push({ id_controle: doc.id_controle });
  if (payload.hash_documento) duplicateChecks.push({ hash_documento: String(payload.hash_documento).trim() });

  if (duplicateChecks.length) {
    const existing = await collection.findOne({ $or: duplicateChecks });
    if (existing) {
      throw new Error('Ja existe um curriculo com os dados informados.');
    }
  }

  if (!doc.id_controle) {
    doc.id_controle = String(await getNextIdControle(collection));
  }
  if (payload.hash_documento) {
    doc.hash_documento = String(payload.hash_documento).trim();
  }
  doc.data_criacao = String(payload.data_criacao || new Date().toISOString()).trim();
  doc.data_atualizacao = String(payload.data_atualizacao || '').trim();

  const result = await collection.insertOne(doc);
  return mongoCandidateToCurriculum({ ...doc, _id: result.insertedId });
}
const COUNTER_ID = 'curriculums_id_controle';

function normalizarTextoChave(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function limparNomeCandidato(value) {
  const raw = String(value || '').trim();

  if (!raw) return '';

  // Exemplo: "William Magliari - Business Analyst | RPA Developer"
  // Salva como nome principal: "William Magliari"
  return raw.split(/\s[-–—]\s/)[0].trim() || raw;
}

function extrairTituloDoResultado(value) {
  const raw = String(value || '').trim();
  const partes = raw.split(/\s[-–—]\s/);

  if (partes.length <= 1) return '';

  return partes.slice(1).join(' - ').trim();
}

async function getNextIdControle(collection) {
  const config = readMongoConfig();
  const client = await getMongoClient(config);
  const counters = client.db(config.dbName).collection('contadores');

  const docs = await collection
    .find(
      { id_controle: { $exists: true, $nin: [null, ''] } },
      { projection: { id_controle: 1 } }
    )
    .toArray();

  const maiorIdAtual = docs.reduce((maior, doc) => {
    const numero = Number(String(doc.id_controle || '').trim());
    return Number.isFinite(numero) ? Math.max(maior, numero) : maior;
  }, 0);

  await counters.updateOne(
    { _id: COUNTER_ID },
    { $max: { seq: maiorIdAtual } },
    { upsert: true }
  );

  const result = await counters.findOneAndUpdate(
    { _id: COUNTER_ID },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );

  const doc = result?.value || result;
  const seq = Number(doc?.seq || maiorIdAtual + 1);

  return String(seq).padStart(2, '0');
}

function selectedCandidateToMongoPayload(candidate = {}, context = {}) {
  const now = new Date().toISOString();

  const rawName = candidate.name || candidate.nome || '';
  const nome = limparNomeCandidato(rawName);
  const titulo = extrairTituloDoResultado(rawName);

  const link = String(candidate.link || '').trim();
  const fonteBusca = String(candidate.source || candidate.fonte || 'Filtro de CVs').trim();

  const cvFilter = context.cvFilter || {};
  const opportunity = context.opportunity || {};
  const user = context.user || {};

  const skills = [
    candidate.skills,
    titulo
  ]
    .filter(Boolean)
    .join(', ');

  const conhecimentoTecnico = String(
    candidate.conhecimento_tecnico
    || candidate.conhecimentoTecnico
    || candidate.technicalKnowledge
    || candidate.technical_knowledge
    || ''
  ).trim();
  const experienciaProfissional = String(
    candidate.experiencia_profissional
    || candidate.experienciaProfissional
    || candidate.professionalExperience
    || candidate.professional_experience
    || ''
  ).trim();

  const payload = {
    nome,
    fonte: fonteBusca,
    data_atualizacao: now,

    nome_original_busca: rawName,
    nome_normalizado: normalizarTextoChave(nome),
    link_origem: link,
    fonte_busca: fonteBusca,
    score_busca: Number(candidate.score || 0),
    observacao_busca: String(candidate.observation || '').trim(),
    origem_candidato: String(candidate.origin || '').trim(),

    oportunidade_id: String(opportunity.id || '').trim(),
    oportunidade_codigo: String(opportunity.opportunityCode || '').trim(),
    oportunidade_nome: String(opportunity.opportunity || '').trim(),
    cv_filter_id: String(cvFilter.id || '').trim(),
    salvo_por: String(user.email || user.name || '').trim()
  };

  if (skills) {
    payload.skills = skills;
  }

  if (conhecimentoTecnico) {
    payload.conhecimento_tecnico = conhecimentoTecnico;
  }

  if (experienciaProfissional) {
    payload.experiencia_profissional = experienciaProfissional;
  }

  const email = String(candidate.email || '').trim().toLowerCase();
  const telefone = String(candidate.telefone || candidate.phone || '').trim();
  const linkedin = /linkedin\.com/i.test(link) ? link : '';

  // Só envia para o MongoDB se realmente existir valor.
  // Isso evita duplicate key em email vazio.
  if (email) {
    payload.email = email;
  }

  if (telefone) {
    payload.telefone = telefone;
  }

  if (linkedin) {
    payload.linkedin = linkedin;
  }

  return payload;
}

function buildSelectedCandidateMongoQuery(payload = {}) {
  const or = [];

  if (payload.email) {
    or.push({ email: payload.email });
  }

  if (payload.linkedin) {
    or.push({ linkedin: payload.linkedin });
  }

  if (payload.link_origem) {
    or.push({ link_origem: payload.link_origem });
  }

  if (payload.nome_normalizado) {
    or.push({
      nome_normalizado: payload.nome_normalizado,
      fonte_busca: payload.fonte_busca || 'Filtro de CVs'
    });
  }

  if (!or.length) {
    return null;
  }

  return { $or: or };
}

export async function upsertSelectedCandidatesIntoMongo({ candidates = [], opportunity = null, cvFilter = null, user = null } = {}) {
  if (!isMongoTalentosConfigured()) {
    return candidates.map(() => null);
  }

  await loadMongoDriver();

  const collection = await getMongoTalentosCollection();
  const results = [];

  for (const candidate of candidates) {
    const payload = selectedCandidateToMongoPayload(candidate, {
      opportunity,
      cvFilter,
      user
    });

    if (!payload.nome) {
      results.push(null);
      continue;
    }

    const query = buildSelectedCandidateMongoQuery(payload);

    if (!query) {
      results.push(null);
      continue;
    }

    const existing = await collection.findOne(query);

    const update = {
      $set: payload
    };

    if (!existing) {
      update.$setOnInsert = {
        id_controle: await getNextIdControle(collection),
        data_criacao: new Date().toISOString()
      };
    }

    const result = await collection.findOneAndUpdate(
      query,
      update,
      {
        upsert: true,
        returnDocument: 'after'
      }
    );

    const doc = result?.value || result;
    results.push(doc ? mongoCandidateToCurriculum(doc) : null);
  }

  return results;
}

export async function renameLegacyCurriculumsCollection() {
  const config = readMongoConfig();
  const client = await getMongoClient(config);
  const db = client.db(config.dbName);
  const sourceName = config.legacyCollectionName || 'candidatos';
  const targetName = config.collectionName || 'curriculums';

  if (!sourceName || sourceName === targetName) {
    return {
      changed: false,
      sourceName,
      targetName,
      message: 'Origem e destino ja apontam para a mesma collection.'
    };
  }

  const collectionNames = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((collection) => collection.name)
  );
  const sourceExists = collectionNames.has(sourceName);
  const targetExists = collectionNames.has(targetName);

  if (!sourceExists && targetExists) {
    const total = await db.collection(targetName).countDocuments({});
    return {
      changed: false,
      sourceName,
      targetName,
      total,
      message: `Migration already applied: ${targetName} exists.`
    };
  }

  if (!sourceExists && !targetExists) {
    return {
      changed: false,
      sourceName,
      targetName,
      total: 0,
      message: `Neither ${sourceName} nor ${targetName} exists.`
    };
  }

  if (sourceExists && targetExists) {
    const [sourceTotal, targetTotal] = await Promise.all([
      db.collection(sourceName).countDocuments({}),
      db.collection(targetName).countDocuments({})
    ]);

    if (targetTotal > 0) {
      return {
        changed: false,
        sourceName,
        targetName,
        sourceTotal,
        targetTotal,
        message: `Both collections exist and target is not empty. Manual review required.`
      };
    }

    await db.collection(targetName).drop();
  }

  await db.collection(sourceName).rename(targetName, { dropTarget: false });
  const total = await db.collection(targetName).countDocuments({});

  return {
    changed: true,
    sourceName,
    targetName,
    total,
    message: `Collection renamed from ${sourceName} to ${targetName}.`
  };
}
