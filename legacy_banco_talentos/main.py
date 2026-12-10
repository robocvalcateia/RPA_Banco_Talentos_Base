"""
Script principal - Orquestração do sistema de Banco de Talentos
"""
import os
import sys
import logging
from datetime import datetime
from tempfile import TemporaryDirectory
from dotenv import load_dotenv

# Carregar variáveis de ambiente
load_dotenv()

# Configurar logging
from utils.logger import LoggerSetup
logger = LoggerSetup.setup()

# Importar módulos
from modules.email_reader import EmailReader
from config.mongodb import get_mongodb
from modules.gemini_extractor import extract_cv_data_detalhado
from modules.cv_quality_gate import validate_cv_quality
from modules.cv_identity import validate_identity
from modules.deduplication import process_candidate_data
from modules.email_processing_journal import EmailProcessingJournal, attachment_key
from modules.original_file_store import OriginalFileStore, save_original_cv_file
from utils.file_handler import FileHandler
from modules.mongodb_handler import get_mongodb_handler
from utils.email_sender import enviar_email_resumo_graph, enviar_confirmacao_recebimento_cv

PROCESSED_FOLDER = "CVs_Processados"
ERROR_FOLDER = "CVs_Processados_Erro"

class BancoTalentosOrchestrator:
    """Orquestra o fluxo completo do sistema"""
    
    def __init__(self):
        """Inicializa o orquestrador"""
        self.logger = logging.getLogger(__name__)
        self.stats = {
            'emails_processados': 0,
            'whatsapp_processados': 0,
            'arquivos_baixados': 0,
            'arquivos_processados': 0,
            'novos_candidatos': 0,
            'candidatos_atualizados': 0,
            'sem_mudancas': 0,
            'arquivos_originais_gravados': 0,
            'arquivos_originais_ja_existentes': 0,
            'originais_verificados': 0,
            'divergencias_verificacao': 0,
            'emails_com_pendencia': 0,
            'emails_retentados': 0,
            'emails_arquivados_conferidos': 0,
            'gate_qualidade_reprovados': 0,
            'erros': 0,

            # NOVO - rastreabilidade
            'erros_por_tipo': {},
            'detalhes_erros': []
        }
        self.new_candidate_ids = []



    def _registrar_erro(self, tipo, mensagem, file_info=None, exception=None, acao=None):
        """
        Registra erro com rastreabilidade para log e envio por e-mail.
        """

        self.stats['erros'] += 1

        if 'erros_por_tipo' not in self.stats:
            self.stats['erros_por_tipo'] = {}

        if 'detalhes_erros' not in self.stats:
            self.stats['detalhes_erros'] = []

        self.stats['erros_por_tipo'][tipo] = self.stats['erros_por_tipo'].get(tipo, 0) + 1

        detalhe = {
            'data_hora': datetime.now().strftime('%d/%m/%Y %H:%M:%S'),
            'tipo': tipo,
            'mensagem': mensagem,
            'arquivo': file_info.get('filename') if file_info else '',
            'origem': file_info.get('source') if file_info else '',
            'email_id': file_info.get('email_id') if file_info else '',
            'assunto_email': file_info.get('email_subject') if file_info else '',
            'data_email': file_info.get('email_date') if file_info else '',
            'acao': acao or '',
            'exception': repr(exception) if exception else ''
        }

        self.stats['detalhes_erros'].append(detalhe)

        self.logger.error(
            f"[{tipo}] {mensagem} | "
            f"Arquivo: {detalhe['arquivo']} | "
            f"Assunto: {detalhe['assunto_email']} | "
            f"Ação: {detalhe['acao']} | "
            f"Exception: {detalhe['exception']}"
        )
    def _fail_attachment(self, journal, state, file_info, code, message, *, retryable=False):
        self._registrar_erro(
            tipo=code, mensagem=message, file_info=file_info,
            acao="Pendente para nova tentativa." if retryable else "Pendente para revisão.",
        )
        return journal.record(
            state, file_info, "repetir" if retryable else "revisao", error=code, detail=message,
        )

    def _receipt(self, result, candidate_data, file_info):
        if os.getenv("PROCESSING_RECEIPT_EMAIL_ENABLED", "true").lower() == "false":
            return
        try:
            notification = enviar_confirmacao_recebimento_cv(
                result.get("nome") or candidate_data.get("Nome"),
                candidate_data.get("Email"),
            )
            if not notification.get("sent"):
                self.logger.warning("Confirmação pendente: %s", notification.get("reason"))
        except Exception as exc:
            self._registrar_erro(
                "falha_confirmacao_recebimento_cv",
                "CV e anexo gravados. Confirmação de recebimento pendente.",
                file_info=file_info, exception=exc,
            )

    def _process_attachment(self, journal, originals, state, file_info):
        prior = state["attachments"].get(attachment_key(file_info["attachment_key"]), {})
        if file_info.get("status") == "ja_verificado":
            self.stats["originais_verificados"] += 1
            return prior
        if file_info.get("status"):
            return self._fail_attachment(
                journal, state, file_info, file_info["status"], file_info["motivo"],
                retryable=file_info["retryable"],
            )

        self.stats["arquivos_baixados"] += 1
        path = file_info["path"]
        digest = FileHandler.generate_file_hash(path)
        if not digest:
            return self._fail_attachment(journal, state, file_info, "falha_gerar_hash",
                                         "Não foi possível ler o anexo para calcular a assinatura.", retryable=True)

        if state.get("fromArchive"):
            verified_original = originals.verified_original(digest)
            if verified_original:
                candidate_id, file_id = verified_original
                self.stats["originais_verificados"] += 1
                return journal.record(state, file_info, "verificado", candidateId=candidate_id, fileId=file_id,
                                      documentHash=digest, operation="sem_mudancas", error="", detail="")

        extraction = extract_cv_data_detalhado(path)
        candidate_data = extraction.get("dados")
        if not extraction.get("success") or not candidate_data:
            return self._fail_attachment(
                journal, state, file_info, extraction.get("erro_tipo") or "falha_extracao_gemini",
                "Os dados do currículo não puderam ser extraídos.", retryable=True,
            )
        quality_result = validate_cv_quality(candidate_data)
        for field in ("status", "issues", "warnings", "metrics"):
            candidate_data[f"CV_Quality_{field.capitalize()}"] = quality_result[field]
        if not quality_result["passed"] or not validate_identity(candidate_data, file_info.get("sender")):
            self.stats["gate_qualidade_reprovados"] += 1
            reason = ", ".join(quality_result["issues"]) or "Identidade do candidato sem evidência suficiente no CV."
            return self._fail_attachment(journal, state, file_info, "gate_qualidade_cv", reason)

        result = process_candidate_data(candidate_data, digest, file_info["source"], file_info["email_date"])
        operation = result.get("status")
        if operation not in {"novo", "atualizado", "sem_mudancas"} or not result.get("id"):
            reason = result.get("erro_tipo") or "falha_processar_candidato"
            return self._fail_attachment(
                journal, state, file_info, reason, "Cadastro não confirmado no Banco de Talentos.",
                retryable=reason != "conflito_identidade_cv",
            )

        if (prior.get("candidateId") == result["id"] and prior.get("documentHash") == digest
                and prior.get("operation") == "novo" and prior.get("status") != "verificado"):
            operation = "novo"
        journal.record(
            state, file_info, "cadastro_gravado", candidateId=result["id"],
            documentHash=digest, operation=operation,
        )
        saved = save_original_cv_file(path, file_info, result, digest, candidate_data, store=originals)
        if not ((saved.get("saved") or saved.get("existing"))
                and originals.verify_link(result["id"], saved.get("file_id"), digest, verify_bytes=True)):
            self.stats["divergencias_verificacao"] += 1
            reason = saved.get("reason") or "original_nao_conferido"
            return self._fail_attachment(
                journal, state, file_info, reason, "Cadastro e PDF/DOC original não estão integralmente vinculados.",
                retryable=reason != "original_vinculado_a_outro_candidato",
            )

        verified = journal.record(
            state, file_info, "verificado",
            candidateId=result["id"], fileId=saved["file_id"], documentHash=digest,
            operation=operation, error="", detail="",
        )
        self.stats["originais_verificados"] += 1
        self.stats["arquivos_processados"] += 1
        counter = "arquivos_originais_gravados" if saved.get("saved") else "arquivos_originais_ja_existentes"
        self.stats[counter] += 1
        operation_counter = {
            "novo": "novos_candidatos", "atualizado": "candidatos_atualizados", "sem_mudancas": "sem_mudancas"
        }
        self.stats[operation_counter[operation]] += 1
        if operation == "novo":
            self.new_candidate_ids.append(str(result["id"]))
            if not state.get("fromArchive"):
                self._receipt(result, candidate_data, file_info)
        return verified

    def _process_message(self, reader, journal, originals, message, scratch):
        state = journal.claim(message)
        if state is None:
            return

        def has_verified(key):
            previous = state["attachments"].get(attachment_key(key), {})
            if previous.get("status") != "verificado":
                return False
            intact = originals.verify_link(
                previous.get("candidateId"), previous.get("fileId"), previous.get("documentHash"),
                verify_bytes=True,
            )
            if not intact:
                self.stats["divergencias_verificacao"] += 1
            return intact

        results = []
        for file_info in reader.files_for_message(message, scratch, has_verified):
            try:
                outcome = self._process_attachment(journal, originals, state, file_info)
            except Exception as exc:
                outcome = self._fail_attachment(
                    journal, state, file_info, "falha_inesperada_no_anexo", type(exc).__name__, retryable=True,
                )
            results.append(outcome)
        verified = bool(results) and all(item["status"] == "verificado" for item in results)
        folder = PROCESSED_FOLDER if verified else ERROR_FOLDER
        retry = not verified and any(item["status"] == "repetir" for item in results)
        moved = reader.move_email(message["id"], folder, current_folder_id=message.get("parentFolderId"))
        if not moved:
            self._registrar_erro(
                "pasta_outlook_nao_confirmada", "Não foi possível confirmar a pasta de destino da mensagem.",
                file_info={"email_id": message["id"], "email_subject": message.get("subject")},
            )
            self.stats["emails_com_pendencia"] += 1
            status = "repetir" if state["executions"] < 4 else "revisao"
            journal.finish(state, status, "", "pasta_outlook_nao_confirmada")
            return
        if not verified:
            self.stats["emails_com_pendencia"] += 1
        journal.finish(state, "verificado" if verified else ("repetir" if retry else "revisao"), folder)

    def run(self):
        try:
            reader = EmailReader()
            database = get_mongodb().get_db()
            journal = EmailProcessingJournal(database, reader.email, os.getenv("EMAIL_PROCESSING_RUN_ID"))
            originals = OriginalFileStore()
            retry_pending = os.getenv("EMAIL_PROCESSING_RETRY_PENDING", "false").lower() == "true"
            automatic_queue = retry_pending and not reader.subject_filter
            incoming = reader.get_emails(known_messages=journal.deferred_messages) if automatic_queue else reader.get_emails()
            messages = list({message["id"]: message for message in incoming}.values())
            self.stats["emails_processados"] = len(messages)
            inbox_ids = {message["id"] for message in messages}
            pending = journal.pending(3) if automatic_queue else []
            reconcile_archive = os.getenv("EMAIL_PROCESSING_RECONCILE_ARCHIVE", "false").lower() == "true"

            with TemporaryDirectory(prefix="alcateia-cv-") as scratch:
                for message in messages:
                    self._process_message(reader, journal, originals, message, scratch)
                archive_slots = reader.max_messages - len(messages) if reconcile_archive else 0
                if archive_slots > 0 and not reader.subject_filter:
                    archive = reader.get_emails(folders=[PROCESSED_FOLDER], limit=archive_slots,
                                                known_messages=journal.known_messages)
                    self.stats["emails_arquivados_conferidos"] = len(archive)
                    self.stats["emails_processados"] += len(archive)
                    for message in archive:
                        inbox_ids.add(message["id"])
                        self._process_message(reader, journal, originals, {**message, "fromArchive": True}, scratch)
                for row in pending:
                    if row["emailId"] in inbox_ids:
                        continue
                    self.stats["emails_retentados"] += 1
                    message = reader.get_message(row["emailId"])
                    if message:
                        self._process_message(reader, journal, originals, message, scratch)
                    else:
                        state = journal.claim({
                            "id": row["emailId"], "subject": row.get("subject"),
                            "receivedDateTime": row.get("receivedAt"),
                        })
                        if state:
                            journal.finish(state, "revisao", "", "mensagem_nao_localizada")
                            self.stats["emails_com_pendencia"] += 1
                            self._registrar_erro(
                                "mensagem_nao_localizada", "E-mail pendente indisponível no Outlook.",
                                file_info={"email_id": row["emailId"], "email_subject": row.get("subject")},
                            )

            self._print_summary()
            total = get_mongodb_handler().get_statistics().get("total_candidatos", 0)
            enviar_email_resumo_graph(self.stats, total)
            return {
                "success": True,
                "message": ("Processamento concluído com pendências registradas." if self.stats["emails_com_pendencia"]
                            else "Processamento concluído."),
                "stats": self.stats, "total_candidatos": total, "new_candidate_ids": self.new_candidate_ids,
            }
        except Exception as exc:
            self.logger.error("Execução incompleta no robô de CVs: %s", type(exc).__name__)
            self._registrar_erro("falha_no_ciclo", "Execução incompleta. O ponto de leitura anterior foi mantido.")
            return {
                "success": False,
                "message": "Não foi possível concluir o ciclo de processamento de CVs.",
                "stats": self.stats, "total_candidatos": 0, "new_candidate_ids": self.new_candidate_ids,
            }

    def _print_summary(self):
        """Imprime resumo das operações"""
        self.logger.info("\n" + "=" * 80)
        self.logger.info(" RESUMO DA EXECUÇÃO")
        self.logger.info("=" * 80)
        self.logger.info(f" E-mails processados: {self.stats['emails_processados']}")
        self.logger.info(f" Mensagens WhatsApp processadas: {self.stats['whatsapp_processados']}")
        self.logger.info(f" Total de arquivos baixados: {self.stats['arquivos_baixados']}")
        self.logger.info(f" Arquivos processados: {self.stats['arquivos_processados']}")
        self.logger.info(f" Novos candidatos: {self.stats['novos_candidatos']}")
        self.logger.info(f" Candidatos atualizados: {self.stats['candidatos_atualizados']}")
        self.logger.info(f"Sem mudanças: {self.stats['sem_mudancas']}")
        self.logger.info(f" Arquivos originais gravados: {self.stats.get('arquivos_originais_gravados', 0)}")
        self.logger.info(f" Arquivos originais ja existentes: {self.stats.get('arquivos_originais_ja_existentes', 0)}")
        self.logger.info(f" Gate qualidade reprovados: {self.stats.get('gate_qualidade_reprovados', 0)}")
        self.logger.info(f" Erros: {self.stats['erros']}")
        if self.stats.get('erros_por_tipo'):
            self.logger.info("\n Erros por tipo:")
            for tipo, quantidade in self.stats['erros_por_tipo'].items():
                self.logger.info(f"  - {tipo}: {quantidade}")

        if self.stats.get('detalhes_erros'):
            self.logger.info("\n Detalhamento dos erros:")
            for erro in self.stats['detalhes_erros']:
                self.logger.info(
                    f"  - [{erro.get('tipo')}] "
                    f"Arquivo: {erro.get('arquivo')} | "
                    f"Assunto: {erro.get('assunto_email')} | "
                    f"Motivo: {erro.get('mensagem')} | "
                    f"Ação: {erro.get('acao')}"
                )
        
        # Estatísticas do MongoDB
        try:
            handler = get_mongodb_handler()
            db_stats = handler.get_statistics()
            self.logger.info("\n Estatísticas do MongoDB:")
            self.logger.info(f"  Total de candidatos: {db_stats.get('total_candidatos', 0)}")
            self.logger.info(f"  Origem E-mail: {db_stats.get('origem_email', 0)}")
            self.logger.info(f"  Origem WhatsApp: {db_stats.get('origem_whatsapp', 0)}")
            self.logger.info(f"  Com E-mail: {db_stats.get('com_email', 0)}")
            self.logger.info(f"  Com Telefone: {db_stats.get('com_telefone', 0)}")
        except Exception as e:
            self.logger.warning(f"Não foi possível obter estatísticas do MongoDB: {e}")
        
        self.logger.info("=" * 80)


def main():
    """Função principal"""
    try:
        orchestrator = BancoTalentosOrchestrator()
        orchestrator.run()
    except Exception as e:
        logger.error(f" Erro fatal: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
