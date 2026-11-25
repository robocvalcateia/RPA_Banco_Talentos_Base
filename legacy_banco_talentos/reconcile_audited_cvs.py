"""Reconcile an explicit CV mailbox audit in the active talent collection."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

from config.mongodb import get_mongodb
from modules.cv_identity import name_key, same_person_name, validate_identity
from modules.cv_quality_gate import validate_cv_quality
from modules.deduplication import DeduplicationHandler
from modules.email_reader import EmailReader
from modules.gemini_extractor import GeminiExtractor
from modules.original_file_store import OriginalFileStore
from utils.file_handler import FileHandler
from utils.validators import Validators


LEGACY_FIELDS = {
    "skills": "Skil", "experiencia_profissional": "Experiencia_Profissional",
    "formacao_academica": "Formacao_Academica", "conhecimento_tecnico": "Conhecimento_Tecnico",
    "cursos_certificacoes": "Cursos_Certificacoes", "nivel_ingles": "Nivel_Idioma_Ingles",
    "nivel_espanhol": "Nivel_Idioma_Espanhol", "endereco": "Endereco", "linkedin": "Link_Linkedin",
}


def _report(row, status, reason="", candidate=None):
    identity = row.get("identidade") or {}
    return {
        "periodo": row.get("periodo", ""), "recebido": row.get("recebido", ""),
        "assunto": row.get("assunto", ""), "arquivo": row.get("arquivo", ""),
        "divergencia": row["status"], "resultado": status, "motivo": reason,
        "nome": (candidate or {}).get("nome") or identity.get("nome") or "",
        "cadastros": row.get("cadastros") or [],
        "idCadastro": str((candidate or {}).get("id_controle") or ""),
        "ocorrencias": row.get("ocorrencias", 1),
    }


def _rank(row):
    evidence = row.get("identidade") or {}
    return (bool(evidence.get("remetente_confere")), bool(evidence.get("cv")), row.get("recebido", ""))


def _unique_documents(rows):
    grouped = defaultdict(list)
    for index, row in enumerate(rows):
        grouped[row.get("sha256") or f"indisponivel/{index}"].append(row)
    for group in grouped.values():
        strongest = max(group, key=_rank)
        identities = {((row.get("identidade") or {}).get("email") or "").lower() for row in group
                      if (row.get("identidade") or {}).get("cv")}
        yield {**strongest, "ocorrencias": len(group), "identidades_conflitantes": len(identities - {""}) > 1}


class Recovery:
    def __init__(self, db):
        self.reader = EmailReader()
        self.store = OriginalFileStore()
        self.dedup = DeduplicationHandler()
        self.legacy = db["candidatos"]
        self.candidates = self.dedup.collection
        if self.candidates.name != "curriculums" or self.reader.email.casefold() != "robocv@alcateiaconsulting.com.br":
            raise RuntimeError("Coleção ativa ou caixa do robô não confirmada.")
        self.names = defaultdict(set)
        for record in self.candidates.find({}, {"nome": 1, "id_controle": 1}):
            tokens = name_key(record.get("nome")).split()
            if len(tokens) >= 2:
                self.names[(tokens[0], tokens[-1])].add(str(record.get("id_controle") or record["_id"]))
        self.extractor = GeminiExtractor.__new__(GeminiExtractor)
        self.extractor.last_error = None

    def _lookup(self, row, digest):
        identity = row.get("identidade") or {}
        email = Validators.normalize_email(identity.get("email"))
        terms = [{"hash_documento": digest}, {"arquivos_originais.hash_documento": digest}]
        if email:
            terms.append({"email": email})
        if identity.get("slug"):
            slug = re.escape(identity["slug"])
            terms.append({"linkedin": {"$regex": r"/in/" + slug + r"(?:/|\?|$)", "$options": "i"}})
        return list(self.candidates.find({"$or": terms}).limit(3))

    def _plan(self, row):
        digest = row.get("sha256")
        identity = row.get("identidade") or {}
        if not digest or row.get("identidades_conflitantes"):
            return "revisao", "Anexo indisponível ou com dados de identificação conflitantes.", None, None
        active = self._lookup(row, digest)
        if len(active) > 1:
            return "revisao", "O e-mail, LinkedIn e hash apontam para mais de um cadastro.", None, None
        record = active[0] if active else None
        old = self.legacy.find_one({"hash_documento": digest})
        file_row = self.store.files_collection.find_one({"metadata.document_hash": digest})
        if record:
            candidate_id = str(record["_id"])
            if (identity.get("cv") and identity.get("remetente_confere")
                    and not same_person_name(identity.get("nome"), record.get("nome"))):
                return "revisao", "A identidade do anexo diverge do cadastro encontrado.", record, old
            if file_row and self.store.verify_link(candidate_id, file_row["_id"], digest):
                if row["status"] == "vinculo_divergente":
                    return "revisao", "Vínculo existente com divergência de identidade.", record, old
                if not self.store.verify_link(candidate_id, file_row["_id"], digest, verify_bytes=True):
                    return "revisao", "O original guardado não corresponde aos bytes do anexo.", record, old
                return "ja_conferido", "Cadastro e original já conferidos.", record, old
            safe_identity = (identity.get("cv") and same_person_name(identity.get("nome"), record.get("nome"))
                             and Validators.normalize_email(identity.get("email"))
                             == Validators.normalize_email(record.get("email")))
            safe_hash = record.get("hash_documento") == digest
            if not (safe_identity or safe_hash):
                return "revisao", "O anexo não tem evidência suficiente para vincular ao cadastro existente.", record, old
            if file_row and (file_row.get("metadata") or {}).get("candidate_id") not in (None, "", candidate_id):
                return "revisao", "O original já está associado a outro cadastro.", record, old
            if not safe_hash and not record.get("tem_arquivo_original") and record.get("hash_documento"):
                return "revisao", "O cadastro tem outro CV atual sem original disponível.", record, old
            return "vincular", "Original da mesma pessoa identificado.", record, old

        if file_row:
            return "revisao", "Original existente sem cadastro ativo identificado com segurança.", None, old
        if row["status"] != "sem_cadastro" or not identity.get("cv"):
            return "revisao", "O documento não comprova um novo cadastro.", None, old
        if old:
            if (not same_person_name(old.get("nome"), identity.get("nome"))
                    or Validators.normalize_email(old.get("email")) != Validators.normalize_email(identity.get("email"))):
                return "revisao", "Os dados do cadastro legado divergem da identidade do anexo.", None, old
        elif not identity.get("remetente_confere"):
            return "revisao", "A identidade precisa ser conferida antes de incluir um cadastro.", None, old
        tokens = name_key(identity.get("nome")).split()
        if len(tokens) < 2 or self.names.get((tokens[0], tokens[-1])):
            return "revisao", "Possível cadastro com outro e-mail ou homônimo na base ativa.", None, old
        return "incluir", "Identidade confirmada no CV e no legado ou remetente.", None, old

    def _get_original(self, row, scratch):
        message = self.reader.get_message(row["id_mensagem"])
        if not message:
            return None
        for attachment in self.reader.files_for_message(message, scratch):
            path = attachment.get("path")
            if path and FileHandler.generate_file_hash(path) == row["sha256"]:
                return attachment
        return None

    def _candidate_data(self, attachment, identity, old):
        path = attachment["path"]
        if Path(path).suffix == ".pdf":
            result = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", path, "-"],
                                    capture_output=True, text=True, encoding="utf-8", timeout=20, check=True)
            text = result.stdout
        else:
            text = self.extractor._extract_text_local(path)
        data = self.extractor._fallback_extract_from_text(text, path) or {}
        data.update(Nome=identity["nome"], Email=identity["email"], Metodo_Extracao="local", Idade="")
        if old:
            for db_field, cv_field in LEGACY_FIELDS.items():
                value = old.get(db_field)
                if isinstance(value, str) and value.strip():
                    if cv_field != "Experiencia_Profissional" or len(value) >= len(data.get(cv_field, "")):
                        data[cv_field] = value
        if not validate_identity(data, attachment.get("sender")):
            return None
        quality = validate_cv_quality(data)
        if not quality["passed"] or len(data.get("Experiencia_Profissional", "")) < 300:
            return None
        for field in ("status", "issues", "warnings", "metrics"):
            data[f"CV_Quality_{field.capitalize()}"] = quality[field]
        return data

    def recover(self, row, *, apply):
        action, reason, record, old = self._plan(row)
        if not apply or action not in {"incluir", "vincular"}:
            return _report(row, action, reason, record)
        with TemporaryDirectory(prefix="alcateia-cv-audit-repair-") as scratch:
            attachment = self._get_original(row, scratch)
            if not attachment:
                return _report(row, "revisao", "Não foi possível reler o anexo com o mesmo hash.", record)
            if action == "incluir":
                identity = row["identidade"]
                data = self._candidate_data(attachment, identity, old)
                if not data or self.dedup.find_duplicate(data, row["sha256"]):
                    return _report(row, "revisao", "Qualidade da extração ou duplicidade requer conferência.")
                result = self.dedup.insert_candidate(data, row["sha256"], "email", attachment["email_date"],
                                                     insert_only=True)
                if result["status"] != "novo":
                    return _report(row, "revisao", "Inclusão não confirmada no banco.")
                record = self.candidates.find_one({"hash_documento": row["sha256"]})
                if not record or str(record["_id"]) != result["id"]:
                    return _report(row, "revisao", "Cadastro gravado sem confirmação de identidade.")
                tokens = name_key(record["nome"]).split()
                self.names[(tokens[0], tokens[-1])].add(str(record["id_controle"]))
            else:
                data = {"Nome": record["nome"]}
                result = {"id": str(record["_id"]), "nome": record["nome"]}
            saved = self.store.save(attachment["path"], attachment, result, row["sha256"], data)
            if not self.store.verify_link(result["id"], saved.get("file_id"), row["sha256"], verify_bytes=True):
                return _report(row, "revisao", "Original vinculado ou gravado sem confirmação completa.", record)
            return _report(row, "incluido" if action == "incluir" else "original_vinculado",
                           "Gravação e download do original conferidos.", record)


def run(audit_id, *, apply):
    hostname = os.environ.get("RENDER_EXTERNAL_URL", "").rstrip("/")
    if (hostname != "https://rpa-banco-talentos-5v5r.onrender.com"
            and os.environ.get("RENDER_SERVICE_NAME") != "rpa-banco-talentos"):
        raise RuntimeError("Execute no serviço autorizado do Banco de Talentos.")
    db = get_mongodb().get_db()
    stage = db.cvEmailAuditStages.find_one({"_id": audit_id})
    if not stage:
        raise RuntimeError("Auditoria completa não encontrada.")
    recovery = Recovery(db)
    reports = []
    counts = Counter()
    # Prefer the most recent verified source for new candidates with multiple versions.
    rows = sorted(_unique_documents(stage["findings"]), key=lambda row: row.get("recebido", ""), reverse=True)
    for index, row in enumerate(rows, 1):
        try:
            report = recovery.recover(row, apply=apply)
        except Exception as exc:
            report = _report(row, "revisao", "Falha durante a conferência: " + type(exc).__name__)
        reports.append(report)
        counts[report["resultado"]] += 1
        if index % 50 == 0:
            print("CV_RECOVERY_PROGRESS", index, dict(counts), flush=True)
    if apply:
        db.cvEmailAudits.update_one({"_id": audit_id}, {"$set": {
            "auditId": audit_id, "checkedAt": datetime.now(timezone.utc), "cutoff": stage["cutoff"],
            "folder": stage["folder"], "periods": stage["periods"], "legacyCount": stage["legacyCount"],
            "initialActiveCount": stage["activeCount"], "recovery": dict(counts), "findings": reports,
        }}, upsert=True)
    print("CV_RECOVERY_DONE", json.dumps({"apply": apply, "findings": len(rows), "counts": counts}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audit_id")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    run(args.audit_id, apply=args.apply)
