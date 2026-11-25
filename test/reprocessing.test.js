import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const repoRoot = path.resolve(import.meta.dirname, '..');

function readRepoFile(relativePath) {
  return readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

test('email reprocessing can run bounded folder batches', () => {
  const serverSource = readRepoFile('server.js');
  const readerSource = readRepoFile('legacy_banco_talentos/modules/email_reader.py');

  assert.match(serverSource, /EMAIL_MAX_MESSAGES/);
  assert.match(serverSource, /maxMessages/);
  assert.match(readerSource, /self\.max_messages/);
  assert.match(readerSource, /folder_emails\[:limit - len\(emails\)\]/);
  assert.match(readerSource, /'\$orderby': 'receivedDateTime desc'/);
  assert.match(readerSource, /hasAttachments eq true/);
  assert.match(readerSource, /len\(emails\) \+ len\(folder_emails\) >= limit/);
  assert.match(serverSource, /EMAIL_INBOX_MAX_MESSAGES \|\| 5/);
  assert.match(serverSource, /EMAIL_INBOX_OVERLAP_MINUTES \|\| 120/);
  assert.match(serverSource, /EMAIL_INBOX_INITIAL_LOOKBACK_HOURS \|\| 48/);
  assert.match(readerSource, /EMAIL_RECEIVED_SINCE/);
  assert.match(readerSource, /def _received_since_filter/);
});

test('email reprocessing filter also matches attachment filenames', () => {
  const readerSource = readRepoFile('legacy_banco_talentos/modules/email_reader.py');

  assert.match(readerSource, /def _normalize_filter_text/);
  assert.match(readerSource, /def _attachment_names_for_filter/);
  assert.match(readerSource, /attachment_text = self\._normalize_filter_text/);
  assert.match(readerSource, /filter_text in attachment_text/);
  assert.match(readerSource, /unicodedata\.normalize\('NFD'/);
});

test('email processing can repeat 100-message batches until folder is empty', () => {
  const serverSource = readRepoFile('server.js');

  assert.match(serverSource, /repeatUntilEmpty/);
  assert.match(serverSource, /emailProcessingCapturedAnything/);
  assert.match(serverSource, /Repetir em lotes ate a pasta esvaziar/);
  assert.match(serverSource, /maxMessages/);
  assert.match(serverSource, /EMAIL_PROCESSING_SYNC_TIMEOUT_MS/);
  assert.match(serverSource, /sync_error/);
  assert.match(serverSource, /EMAIL_PROCESSING_COMPLEMENTARY_SYNC_ENABLED \|\| 'false'/);
});

test('production inbox processing is scheduled every six hours with log recipients', () => {
  const serverSource = readRepoFile('server.js');
  const runtimeSource = readRepoFile('email-processing-runtime.js');

  assert.match(serverSource, /EMAIL_INBOX_PROCESSING_INTERVAL_MS/);
  assert.match(serverSource, /EMAIL_INBOX_INTERVAL_HOURS \|\| 6/);
  assert.match(serverSource, /startScheduledInboxEmailProcessingJob/);
  assert.match(serverSource, /folders: 'inbox'/);
  assert.match(serverSource, /GRAPH_EMAIL_TO: buildGraphLogRecipients/);
  assert.match(serverSource, /createEmailProcessingRuntimeStore/);
  assert.match(serverSource, /EMAIL_PROCESSING_MAX_RUNTIME_MINUTES \|\| 45/);
  assert.match(runtimeSource, /tick\('startup'\)/);
  assert.match(runtimeSource, /leaseExpiresAt/);
  assert.match(runtimeSource, /emailProcessingRuns/);
  assert.match(runtimeSource, /normalizedStatus === 'success'[\s\S]*lastSuccessAt: completedAt/);
  assert.match(runtimeSource, /lastSuccessAt\.getTime\(\) - Math\.max/);
  assert.match(runtimeSource, /recoverOrphaned/);
  assert.match(runtimeSource, /lastHeartbeatAt/);
  assert.match(runtimeSource, /catchUpPending/);
  assert.match(runtimeSource, /onSuccess/);
  assert.match(serverSource, /startCandidateFitReconciliation\(since\)/);
  assert.match(serverSource, /summaryEmailEnabled: false/);
  assert.match(serverSource, /summarizeEmailProcessingCycle\(runs, since\)/);
  assert.match(serverSource, /if \(!catchUp\)/);
  assert.match(serverSource, /Ciclo vazio; resumo nao enviado/);
  assert.match(serverSource, /Erros tecnicos/);
  assert.match(serverSource, /EMAIL_PROCESSING_ORPHAN_STALE_MINUTES \|\| 3/);
  assert.match(serverSource, /EMAIL_INBOX_CATCH_UP_MINUTES \|\| 2/);
});

test('automatic batches suppress the legacy per-batch processing email', () => {
  const serverSource = readRepoFile('server.js');
  const senderSource = readRepoFile('legacy_banco_talentos/utils/email_sender.py');

  assert.match(serverSource, /PROCESSING_SUMMARY_EMAIL_ENABLED/);
  assert.match(senderSource, /PROCESSING_SUMMARY_EMAIL_ENABLED/);
  assert.match(senderSource, /consolidacao controlada pelo agendador/);
});

test('Gemini extraction bounds attempts and each remote call', () => {
  const extractorSource = readRepoFile('legacy_banco_talentos/modules/gemini_extractor.py');

  assert.match(extractorSource, /GEMINI_MAX_ATTEMPTS", "2"/);
  assert.match(extractorSource, /GEMINI_RETRY_DELAY_SECONDS", "5"/);
  assert.match(extractorSource, /GEMINI_ATTEMPT_TIMEOUT_SECONDS", "120"/);
  assert.match(extractorSource, /signal\.setitimer\(signal\.ITIMER_REAL, attempt_timeout_seconds\)/);
});

test('Microsoft Graph calls used by inbox processing have bounded timeouts', () => {
  const readerSource = readRepoFile('legacy_banco_talentos/modules/email_reader.py');
  const senderSource = readRepoFile('legacy_banco_talentos/utils/email_sender.py');

  assert.match(readerSource, /def _graph_timeout/);
  assert.match(readerSource, /GRAPH_CONNECT_TIMEOUT_SECONDS/);
  assert.match(readerSource, /GRAPH_REQUEST_TIMEOUT_SECONDS/);
  assert.equal(
    (readerSource.match(/requests\.(?:get|post)\(/g) || []).length,
    (readerSource.match(/timeout=_graph_timeout\(\)/g) || []).length
  );
  assert.match(senderSource, /timeout=\(connect_timeout, read_timeout\)/);
});

test('admin mail search is read-only and uses Microsoft Graph diagnostics', () => {
  const serverSource = readRepoFile('server.js');

  assert.match(serverSource, /getMailSearchDiagnostics/);
  assert.match(serverSource, /pathname === '\/api\/admin\/mail-search'/);
  assert.match(serverSource, /request\.method === 'GET'/);
  assert.match(serverSource, /\$search=/);
  assert.doesNotMatch(serverSource, /mail-search'[\s\S]{0,800}startLegacyEmailProcessing/);
});

test('candidate reprocessing preserves existing non-empty data when extraction returns blanks', () => {
  const deduplicationSource = readRepoFile('legacy_banco_talentos/modules/deduplication.py');
  const updateCandidateSource = deduplicationSource.slice(deduplicationSource.indexOf('    def update_candidate'));

  assert.match(deduplicationSource, /def _has_value/);
  assert.match(deduplicationSource, /def _set_if_filled/);
  assert.match(deduplicationSource, /existing_doc = self\.collection\.find_one/);
  assert.match(deduplicationSource, /Campos existentes preservados/);
  assert.match(updateCandidateSource, /for field_name, value in field_map\.items\(\):\s+self\._set_if_filled/s);
  assert.doesNotMatch(updateCandidateSource, /'experiencia_profissional': candidate_data\.get\('Experiencia_Profissional', ''\)\.strip\(\)/);
});

test('reprocessing stores original CV files with candidate links', () => {
  const mainSource = readRepoFile('legacy_banco_talentos/main.py');
  const storeSource = readRepoFile('legacy_banco_talentos/modules/original_file_store.py');

  assert.match(mainSource, /save_original_cv_file/);
  assert.match(mainSource, /arquivos_originais_gravados/);
  assert.match(mainSource, /arquivos_originais_ja_existentes/);
  assert.match(storeSource, /gridfs\.GridFS/);
  assert.match(storeSource, /metadata\.document_hash/);
  assert.match(storeSource, /unique=True/);
  assert.match(storeSource, /arquivos_originais/);
  assert.match(storeSource, /tem_arquivo_original/);
});

test('reprocessing checks every linked original before moving the Outlook message', () => {
  const mainSource = readRepoFile('legacy_banco_talentos/main.py');
  const storeSource = readRepoFile('legacy_banco_talentos/modules/original_file_store.py');

  assert.match(mainSource, /originals\.verify_link\(result\["id"\], saved\.get\("file_id"\), digest, verify_bytes=True\)/);
  assert.match(mainSource, /all\(item\["status"\] == "verificado" for item in results\)/);
  assert.match(mainSource, /PROCESSED_FOLDER if verified else ERROR_FOLDER/);
  assert.match(storeSource, /return False/);
  assert.match(storeSource, /falha_vincular_candidato/);
  assert.match(storeSource, /result\.matched_count/);
});

test('novo CV gravado dispara confirmação ao candidato somente depois do sucesso', () => {
  const mainSource = readRepoFile('legacy_banco_talentos/main.py');
  const senderSource = readRepoFile('legacy_banco_talentos/utils/email_sender.py');
  assert.match(mainSource, /"verificado",[\s\S]*if operation == "novo":[\s\S]*self\._receipt\(/);
  assert.match(mainSource, /enviar_confirmacao_recebimento_cv/);
  assert.match(senderSource, /Confirmação de recebimento do seu CV/);
  assert.match(senderSource, /Te informaremos assim que encontrarmos uma vaga/);
  assert.match(senderSource, /<p>Atenciosamente<\/p>/);
});

test('reprocessing blocks sparse CV extraction before moving email to success', () => {
  const mainSource = readRepoFile('legacy_banco_talentos/main.py');
  const gateSource = readRepoFile('legacy_banco_talentos/modules/cv_quality_gate.py');
  const deduplicationSource = readRepoFile('legacy_banco_talentos/modules/deduplication.py');
  const emailSource = readRepoFile('legacy_banco_talentos/utils/email_sender.py');

  assert.match(mainSource, /from modules\.cv_quality_gate import validate_cv_quality/);
  assert.match(mainSource, /quality_result = validate_cv_quality\(candidate_data\)/);
  assert.match(mainSource, /gate_qualidade_cv/);
  assert.match(mainSource, /validate_identity\(candidate_data, file_info\.get\("sender"\)\)/);
  assert.match(mainSource, /ERROR_FOLDER/);
  assert.match(gateSource, /experiencia_profissional_incompleta_frente_ao_anexo_original/);
  assert.match(gateSource, /experiencia_profissional_menor_que_25_porcento_da_fonte/);
  assert.match(deduplicationSource, /texto_integral_original/);
  assert.match(deduplicationSource, /cv_quality_status/);
  assert.match(emailSource, /Reprovados no gate de qualidade/);
});

test('curriculum detail exposes original CV download from GridFS without bootstrapping blobs', () => {
  const serverSource = readRepoFile('server.js');
  const mongoSource = readRepoFile('mongo_talentos.js');
  const indexSource = readRepoFile('public/index.html');
  const appSource = readRepoFile('public/app.js');

  assert.match(indexSource, /openOriginalCurriculumButton/);
  assert.match(indexSource, /CV Original/);
  assert.match(appSource, /hasOriginalCurriculumFile/);
  assert.match(appSource, /originalButton\.disabled = false/);
  assert.match(appSource, /curriculum\?\.id_controle \|\| curriculum\?\.idControle \|\| curriculum\?\.mongoId \|\| curriculum\?\.id/);
  assert.match(appSource, /apiDownload\(`\/api\/curriculums\/\$\{encodeURIComponent\(curriculumIdentifier\(current\)\)\}\/original-file`/);
  assert.match(serverSource, /original-file\$\//);
  assert.match(serverSource, /const curriculumId = decodeURIComponent\(parts\.at\(-2\)\)/);
  assert.match(serverSource, /mergedCurriculumPayload\.id_controle = baseCurriculum\.id_controle/);
  assert.match(serverSource, /mergedCurriculumPayload\.mongoId = baseCurriculum\.mongoId/);
  assert.match(serverSource, /sendStreamDownload/);
  assert.match(mongoSource, /GridFSBucket/);
  assert.match(mongoSource, /getOriginalCurriculumFileFromMongo/);
  assert.match(mongoSource, /metadata\.candidate_name/);
  assert.match(mongoSource, /originalFileNameFallbackQuery/);
  assert.match(mongoSource, /originalFileMatchesCandidate/);
  assert.match(mongoSource, /candidate_original_files/);
  assert.doesNotMatch(mongoSource, /data: 1/);
});

test('black flag is edited as a logical field with current observation', () => {
  const appSource = readRepoFile('public/app.js');
  const indexSource = readRepoFile('public/index.html');

  assert.match(indexSource, /blacklistCurriculumButton/);
  assert.match(appSource, /select name="blackflag"/);
  assert.match(appSource, /blacklistButton\.classList\.add\(blacklisted \? 'danger-action' : 'primary-action'\)/);
  assert.match(appSource, /blackflag: nextBlacklisted/);
  assert.match(appSource, /blackflagObservation: observation/);
  assert.doesNotMatch(appSource, /dataset\.nextBlacklist/);
});

test('curriculum detail action buttons stay green except variable black flag', () => {
  const appSource = readRepoFile('public/app.js');
  const indexSource = readRepoFile('public/index.html');
  const greenActionIds = [
    'selectCurriculumCandidateButton',
    'editCurriculumButton',
    'saveCurriculumButton',
    'cancelCurriculumEditButton',
    'exportAlcateiaButton',
    'exportDttButton',
    'openOriginalCurriculumButton',
    'curriculumObservationsButton'
  ];

  for (const actionId of greenActionIds) {
    assert.match(indexSource, new RegExp(`class="primary-action" id="${actionId}"`));
  }

  assert.match(appSource, /blacklistButton\.classList\.add\(blacklisted \? 'danger-action' : 'primary-action'\)/);
});

test('selected candidate observation is persisted in immutable curriculum history', () => {
  const serverSource = readRepoFile('server.js');

  assert.match(serverSource, /appendCurriculumObservationOnce/);
  assert.match(serverSource, /candidate\.observation/);
  assert.match(serverSource, /Selecionado para oportunidade/);
  assert.match(serverSource, /writeDatabaseCollections\(db, \['selectedCandidates', 'candidateMovements', 'curriculumObservations'\]\)/);
});
