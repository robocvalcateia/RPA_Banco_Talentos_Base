"""Checks for identity evidence in a CV before updating the talent bank."""

import re
import unicodedata

from utils.validators import Validators


def name_key(value):
    text = unicodedata.normalize("NFKD", str(value or "")).casefold()
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return " ".join(re.findall(r"[a-z]+", text))


def same_person_name(first, second):
    a, b = name_key(first).split(), name_key(second).split()
    return bool(a and b and len(a) >= 2 and len(b) >= 2 and a[0] == b[0]
                and (a[-1] == b[-1] or set(a).issubset(b) or set(b).issubset(a)))


def _plausible_name(value):
    raw = str(value or "").strip()
    words = name_key(raw).split()
    blocked = {
        "curriculo", "resume", "professional", "summary", "resumo", "perfil", "pagina", "page",
        "objetivo", "consultor", "consultora", "analista", "manager", "specialist", "coordenador",
        "coordenadora", "especialista", "desenvolvedor", "developer", "faculdade", "universidade",
        "experiencia", "experience", "confidential", "contato", "recrutamento", "certification",
    }
    return (2 <= len(words) <= 9 and not re.search(r"[\d@/:|]", raw)
            and not blocked.intersection(words))


def validate_identity(candidate, sender=None):
    """Accept Gemini data with a plausible identity. Local extraction requires CV header evidence."""
    sender = sender or {}
    email = Validators.normalize_email(candidate.get("Email"))
    phone = Validators.normalize_phone(candidate.get("Telefone"))
    linkedin = str(candidate.get("Link_Linkedin") or "")
    name = str(candidate.get("Nome") or "")
    if candidate.get("Metodo_Extracao") != "local":
        return _plausible_name(name) and bool(email or phone or "linkedin.com/in/" in linkedin.lower())

    lines = [line.strip() for line in (candidate.get("Texto_Integral_Original") or "").splitlines() if line.strip()]
    name_header = " " + name_key(" ".join(lines[:5])) + " "
    contact_header = " ".join(lines[:14]).casefold()
    sender_name = str(sender.get("name") or "")
    sender_address = str(sender.get("address") or "").casefold()
    if (email and email == sender_address and _plausible_name(sender_name)
            and (" " + name_key(sender_name) + " ") in name_header):
        # Prefer the visible CV header over a title guessed from interleaved PDF lines.
        name = sender_name
        candidate["Nome"] = name
    if not _plausible_name(name) or (" " + name_key(name) + " ") not in name_header:
        return False
    if email and email in contact_header:
        return True
    return bool(phone and len(re.sub(r"\D", "", phone)) >= 10
                and re.sub(r"\D", "", phone) in re.sub(r"\D", "", contact_header)
                or linkedin and linkedin.split("/in/")[-1].strip("/").casefold() in contact_header)
