from email.message import EmailMessage
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "legacy_banco_talentos"))
import main
from modules.cv_identity import validate_identity
from modules.deduplication import DeduplicationHandler, CandidateIdentityConflict
from modules.email_processing_journal import EmailProcessingJournal, attachment_key
from modules.email_reader import EmailReader
from pymongo.errors import DuplicateKeyError
import requests


BASE = {"id": "outlook-immutable-id", "subject": "Candidatura", "receivedDateTime": "2026-11-25T08:30:00Z"}


class Journal:
    def __init__(self):
        self.state = {"attachments": {}, "executions": 1}
        self.finished = []

    def claim(self, message):
        return self.state

    def record(self, state, file_info, status, **details):
        key = attachment_key(file_info["attachment_key"])
        value = {**state["attachments"].get(key, {}), **details, "status": status}
        state["attachments"][key] = value
        return value

    def finish(self, state, status, folder, error=""):
        self.finished.append((status, folder, error))


def cv_rows(can_skip, status=None):
    base = {"source": "email", "email_id": BASE["id"], "email_date": BASE["receivedDateTime"]}
    rows = []
    for key in ("a", "b"):
        row_status = "ja_verificado" if can_skip(key) else status if key == "b" else None
        rows.append({**base, "attachment_key": key, "path": key, "filename": key + ".pdf",
                     "status": row_status, "motivo": "erro de leitura", "retryable": True})
    return rows


class EmailPipelineTests(TestCase):
    def setUp(self):
        self.reader = MagicMock()
        self.reader.move_email.return_value = True
        self.journal = Journal()
        self.originals = MagicMock()
        self.originals.verify_link.return_value = True
        extraction = patch.object(main, "extract_cv_data_detalhado", return_value={"success": True, "dados": {
            "Nome": "Pessoa Exemplo", "Email": "pessoa@example.test",
        }})
        self.extract = extraction.start()
        self.addCleanup(extraction.stop)
        self.addCleanup(patch.stopall)
        patch.object(main.FileHandler, "generate_file_hash", side_effect=lambda path: "sha-" + path).start()
        result = patch.object(main, "process_candidate_data", side_effect=lambda data, sha, source, date: {
            "status": "novo", "id": "record-" + sha, "nome": data["Nome"],
        })
        self.process_candidate = result.start()
        self.receipt = patch.object(main, "enviar_confirmacao_recebimento_cv", return_value={"sent": True}).start()

    def test_partial_write_retries_only_the_attachment_without_a_verified_original(self):
        self.reader.files_for_message.side_effect = lambda msg, scratch, can_skip: cv_rows(can_skip)
        first = main.BancoTalentosOrchestrator()
        with patch.object(main, "save_original_cv_file", side_effect=[
            {"saved": True, "file_id": "file-a"}, OSError("storage interrupted"),
        ]):
            first._process_message(self.reader, self.journal, self.originals, BASE, ".")
        self.assertEqual(self.journal.finished[-1][:2], ("repetir", main.ERROR_FOLDER))
        self.assertEqual(self.receipt.call_count, 1)
        self.assertEqual(self.journal.state["attachments"][attachment_key("b")]["candidateId"], "record-sha-b")

        self.process_candidate.side_effect = None
        self.process_candidate.return_value = {"status": "sem_mudancas", "id": "record-sha-b", "nome": "Pessoa Exemplo"}
        with patch.object(main, "save_original_cv_file", return_value={"saved": True, "file_id": "file-b"}) as save:
            second = main.BancoTalentosOrchestrator()
            second._process_message(self.reader, self.journal, self.originals, BASE, ".")
            save.assert_called_once()
            self.assertEqual(save.call_args.args[0], "b")
        self.assertEqual(self.journal.finished[-1][:2], ("verificado", main.PROCESSED_FOLDER))
        self.assertEqual(self.extract.call_count, 3)
        self.assertEqual(self.receipt.call_count, 2)
        self.assertEqual(second.new_candidate_ids, ["record-sha-b"])

    def test_missing_attachment_stops_success_in_either_order(self):
        with patch.object(main, "save_original_cv_file", return_value={"saved": True, "file_id": "file-a"}):
            for reverse in (False, True):
                journal = Journal()
                self.reader.files_for_message.side_effect = lambda m, s, check: (
                    list(reversed(cv_rows(check, "falha_download_anexo")))
                    if reverse else cv_rows(check, "falha_download_anexo")
                )
                main.BancoTalentosOrchestrator()._process_message(self.reader, journal, self.originals, BASE, ".")
                self.assertEqual(journal.finished[-1][:2], ("repetir", main.ERROR_FOLDER))

    def test_missing_gridfs_bytes_never_confirms_or_sends_receipt(self):
        self.originals.verify_link.return_value = False
        self.reader.files_for_message.side_effect = lambda msg, scratch, can_skip: cv_rows(can_skip)
        with patch.object(main, "save_original_cv_file", return_value={"saved": True, "file_id": "file-x"}):
            main.BancoTalentosOrchestrator()._process_message(self.reader, self.journal, self.originals, BASE, ".")
        self.assertEqual(self.journal.finished[-1][:2], ("repetir", main.ERROR_FOLDER))
        self.receipt.assert_not_called()

    def test_archived_cv_reuses_verified_original_without_extraction_or_receipt(self):
        self.journal.state["fromArchive"] = True
        self.originals.verified_original.return_value = ("existing-cv", "existing-file")
        self.reader.files_for_message.side_effect = lambda msg, scratch, check: cv_rows(check)
        run = main.BancoTalentosOrchestrator()
        run._process_message(self.reader, self.journal, self.originals, BASE, ".")
        self.assertEqual(self.journal.finished[-1][:2], ("verificado", main.PROCESSED_FOLDER))
        self.assertEqual(run.stats["originais_verificados"], 2)
        self.extract.assert_not_called()
        self.receipt.assert_not_called()

    def test_archived_missing_cv_is_recovered_without_a_duplicate_receipt(self):
        self.journal.state["fromArchive"] = True
        self.originals.verified_original.return_value = None
        self.reader.files_for_message.side_effect = lambda msg, scratch, check: cv_rows(check)[:1]
        run = main.BancoTalentosOrchestrator()
        with patch.object(main, "save_original_cv_file", return_value={"saved": True, "file_id": "file-a"}):
            run._process_message(self.reader, self.journal, self.originals, BASE, ".")
        self.assertEqual(self.journal.finished[-1][:2], ("verificado", main.PROCESSED_FOLDER))
        self.assertEqual(run.new_candidate_ids, ["record-sha-a"])
        self.receipt.assert_not_called()

    def test_outlook_failure_keeps_previous_read_window(self):
        self.reader.get_emails.side_effect = requests.Timeout()
        with patch.object(main, "EmailReader", return_value=self.reader), patch.object(main, "get_mongodb"), \
                patch.object(main, "EmailProcessingJournal"), patch.object(main, "OriginalFileStore"):
            outcome = main.BancoTalentosOrchestrator().run()
        self.assertFalse(outcome["success"])
        self.assertEqual(outcome["stats"]["erros"], 1)

    def test_local_fallback_cannot_register_a_section_title_as_person(self):
        data = {"Nome": "Resumo Profissional", "Email": "pessoa@example.test", "Metodo_Extracao": "local",
                "Texto_Integral_Original": "Pessoa Exemplo\npessoa@example.test\nResumo Profissional"}
        self.assertFalse(validate_identity(data))
        self.assertTrue(validate_identity(data, {"name": "Pessoa Exemplo", "address": "pessoa@example.test"}))
        self.assertEqual(data["Nome"], "Pessoa Exemplo")

    def test_retry_skips_download_of_verified_attachment_and_handles_forwarded_cv(self):
        reader = EmailReader.__new__(EmailReader)
        reader.get_email_attachments = MagicMock(return_value=[
            {"id": "a", "name": "already.pdf", "@odata.type": "#microsoft.graph.fileAttachment"},
            {"id": "b", "name": "forwarded", "@odata.type": "#microsoft.graph.itemAttachment"},
            {"id": "c", "name": "inline.png", "isInline": True},
        ])
        inner = EmailMessage()
        inner.set_content("Candidatura")
        inner.add_attachment(b"%PDF-example", maintype="application", subtype="pdf", filename="cv.pdf")
        reader._attachment_bytes = MagicMock(return_value=inner.as_bytes())
        with TemporaryDirectory() as scratch:
            rows = reader.files_for_message(BASE, scratch, lambda key: key == "anexo:a")
            self.assertEqual(rows[0]["status"], "ja_verificado")
            self.assertEqual(rows[1]["filename"], "cv.pdf")
            self.assertEqual(Path(rows[1]["path"]).read_bytes(), b"%PDF-example")
        reader._attachment_bytes.assert_called_once_with(BASE["id"], "b")

    def test_move_404_requires_check_of_actual_destination(self):
        reader = EmailReader.__new__(EmailReader)
        reader.mailbox_url = "https://graph.microsoft.com/v1.0/users/robot"
        reader._get_folder_id = MagicMock(return_value="processed-folder")
        reader._immutable_headers = MagicMock(return_value={})
        reader.get_message = MagicMock(return_value={"parentFolderId": "some-other-folder"})
        with patch("modules.email_reader.requests.post") as post:
            post.return_value.ok = False
            post.return_value.status_code = 404
            self.assertFalse(reader.move_email(BASE["id"], main.PROCESSED_FOLDER))
            reader.get_message.return_value = {"parentFolderId": "processed-folder"}
            self.assertTrue(reader.move_email(BASE["id"], main.PROCESSED_FOLDER))

    def test_archive_scan_follows_pagination_after_excluding_tracked_messages(self):
        reader = EmailReader.__new__(EmailReader)
        reader.mailbox_url = "https://graph.microsoft.com/v1.0/users/robot"
        reader.max_messages = 5
        reader.subject_filter = ""
        reader._get_folder_id = MagicMock(return_value="processed-folder")
        reader._immutable_headers = MagicMock(return_value={})
        reader._received_since_filter = MagicMock(return_value=BASE["receivedDateTime"])
        next_page = reader.mailbox_url + "/mailFolders/processed-folder/messages?$skip=50"
        with patch("modules.email_reader.requests.get") as get:
            get.side_effect = [MagicMock(**{"json.return_value": {
                "value": [{"id": "a"}], "@odata.nextLink": next_page,
            }}), MagicMock(**{"json.return_value": {"value": [{"id": "b"}, {"id": "c"}]}})]
            rows = reader.get_emails(folders=[main.PROCESSED_FOLDER], limit=1,
                                     known_messages=lambda ids: set(ids) & {"a"})
        self.assertEqual(rows, [{"id": "b"}])
        self.assertEqual(get.call_count, 2)

    def test_existing_lease_blocks_second_runner(self):
        database = MagicMock()
        journal = EmailProcessingJournal(database, "robot@example.test", "second")
        journal.collection.find_one_and_update.side_effect = DuplicateKeyError("lease busy")
        self.assertIsNone(journal.claim(BASE))

    def test_inbox_scan_defers_leases_retries_and_exhausted_folder_moves(self):
        journal = EmailProcessingJournal(MagicMock(), "robot@example.test", "next")
        journal.collection.find.return_value = [{"emailId": "cooldown"}, {"emailId": "leased"}]
        self.assertEqual(journal.deferred_messages(["cooldown", "leased", "ready"]), {"cooldown", "leased"})
        query = journal.collection.find.call_args.args[0]
        self.assertEqual(len(query["_id"]["$in"]), 3)
        self.assertEqual(query["$or"][1]["status"], "repetir")
        self.assertEqual(query["$or"][2], {"status": "revisao", "error": "pasta_outlook_nao_confirmada"})

    def test_duplicate_and_older_attachment_preserve_the_current_profile(self):
        handler = DeduplicationHandler.__new__(DeduplicationHandler)
        handler.find_duplicate = MagicMock(return_value={
            "_id": "same", "nome": "Pessoa Exemplo", "hash_documento": "new",
            "data_origem": "2026-11-24T00:00:00Z", "arquivos_originais": [{"hash_documento": "old"}],
        })
        handler.update_candidate = MagicMock()
        data = {"Nome": "Pessoa Exemplo", "Email": "pessoa@example.test"}
        self.assertEqual(handler.process_candidate(data, "old", "email", "2026-11-25T00:00:00Z")["status"], "sem_mudancas")
        self.assertEqual(handler.process_candidate(data, "unseen", "email", "2026-10-25T00:00:00Z")["status"], "sem_mudancas")
        handler.update_candidate.assert_not_called()
        handler.find_duplicate.side_effect = CandidateIdentityConflict("conflito")
        self.assertEqual(handler.process_candidate(data, "x", "email", "")["erro_tipo"], "conflito_identidade_cv")
