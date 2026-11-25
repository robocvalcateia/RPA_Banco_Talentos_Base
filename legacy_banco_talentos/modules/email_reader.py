"""
Mdulo para leitura de e-mails via Microsoft Graph
"""
import requests
import os
from datetime import datetime, timedelta, timezone
import logging
import unicodedata
from email.parser import BytesParser
from pathlib import Path
from urllib.parse import quote
from uuid import uuid4
from email import policy
from config.microsoft_graph import get_microsoft_graph
from utils.file_handler import FileHandler

logger = logging.getLogger(__name__)

from dotenv import load_dotenv
import os

load_dotenv()
EXTENSOES_VALIDAS = {'.pdf', '.doc', '.docx', '.eml'}
CV_EXTENSIONS = EXTENSOES_VALIDAS - {'.eml'}
MAX_ATTACHMENT_BYTES = 30 * 1024 * 1024


def _graph_timeout():
    """Limita conexão e leitura para evitar que a rotina fique presa no Graph."""
    connect_timeout = max(3, int(os.getenv('GRAPH_CONNECT_TIMEOUT_SECONDS', '10') or 10))
    read_timeout = max(5, int(os.getenv('GRAPH_REQUEST_TIMEOUT_SECONDS', '30') or 30))
    return (connect_timeout, read_timeout)

def obter_extensao(filename):
    return os.path.splitext(filename or '')[1].lower() or 'sem_extensao'

class EmailReader:
    """L e-mails e baixa anexos"""
    
    def __init__(self):
        """Inicializa o leitor de e-mails"""
        self.graph_config = get_microsoft_graph()
        self.base_url = "https://graph.microsoft.com/v1.0"
        self.email = self.graph_config.get_email()
        self.mailbox_url = f"{self.base_url}/users/{quote(self.email, safe='')}"
        self.folder_ids = {}
        self.dias_atras = int(os.getenv('DIAS_ATRAS', 730))
        self.received_since = os.getenv('EMAIL_RECEIVED_SINCE', '').strip()
        self.subject_filter = os.getenv('EMAIL_SUBJECT_FILTER', '').strip().lower()
        self.max_messages = max(0, int(os.getenv('EMAIL_MAX_MESSAGES', '0') or 0))
        self.folder_names = [
            folder.strip()
            for folder in os.getenv('EMAIL_FOLDERS', 'inbox').split(',')
            if folder.strip()
        ]

    def _received_since_filter(self):
        """Usa o checkpoint do agendador; mantém DIAS_ATRAS como contingência manual."""
        if self.received_since:
            try:
                parsed = datetime.fromisoformat(self.received_since.replace('Z', '+00:00'))
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=timezone.utc)
                return parsed.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
            except ValueError:
                logger.warning(
                    f"EMAIL_RECEIVED_SINCE invalido ({self.received_since}); "
                    f"usando contingencia de {self.dias_atras} dias."
                )
        date_limit = datetime.now(timezone.utc) - timedelta(days=self.dias_atras)
        return date_limit.strftime('%Y-%m-%dT%H:%M:%SZ')

    def _get_folder_page(self, url, headers, params=None):
        folders = []
        request_params = params

        while url:
            response = requests.get(
                url,
                headers=headers,
                params=request_params,
                timeout=_graph_timeout()
            )
            response.raise_for_status()
            payload = response.json()
            folders.extend(payload.get("value", []))
            url = payload.get('@odata.nextLink')
            request_params = None

        return folders

    def _get_child_folders(self, folder_id, headers):
        url = f"{self.base_url}/users/{self.email}/mailFolders/{folder_id}/childFolders"
        return self._get_folder_page(url, headers, params={'$top': 999})

    def _get_folder_id(self, folder_name):
        """Resolve o ID de uma pasta pelo displayName, inclusive subpastas."""
        normalized_folder_name = folder_name.strip().lower()
        if normalized_folder_name == 'inbox':
            return 'inbox'
        if normalized_folder_name in self.folder_ids:
            return self.folder_ids[normalized_folder_name]

        headers = self.graph_config.get_headers()
        folders_url = f"{self.base_url}/users/{self.email}/mailFolders"
        folders = self._get_folder_page(folders_url, headers, params={'$top': 999})
        queue = [(folder, folder.get("displayName", "")) for folder in folders]
        visited = set()
        available_paths = []

        while queue:
            folder, folder_path = queue.pop(0)
            folder_path = folder_path.strip()
            folder_id = folder.get("id")
            if not folder_id or folder_id in visited:
                continue
            visited.add(folder_id)
            available_paths.append(folder_path)

            display_name = folder.get("displayName", "").strip()
            if display_name.lower() == normalized_folder_name or folder_path.lower() == normalized_folder_name:
                logger.info(f" Pasta encontrada para leitura: {folder_path}")
                self.folder_ids[normalized_folder_name] = folder_id
                return folder_id

            for child in self._get_child_folders(folder_id, headers):
                child_path = f"{folder_path}/{child.get('displayName', '').strip()}"
                queue.append((child, child_path))

        logger.warning(f"Pasta nao encontrada para leitura: {folder_name}")
        if available_paths:
            logger.warning("Pastas disponiveis: " + " | ".join(available_paths[:120]))
        return None

    @staticmethod
    def _normalize_filter_text(value):
        text = unicodedata.normalize('NFD', str(value or ''))
        text = ''.join(char for char in text if unicodedata.category(char) != 'Mn')
        return ' '.join(text.lower().split())

    def _attachment_names_for_filter(self, email_item):
        if not email_item.get('hasAttachments'):
            return []
        return [
            str(attachment.get('name') or '')
            for attachment in self.get_email_attachments(email_item.get('id'), metadata_only=True)
            if attachment.get('name')
        ]

    def _matches_subject_filter(self, email_item, attachment_names=None):
        if not self.subject_filter:
            return True

        filter_text = self._normalize_filter_text(self.subject_filter)
        subject = self._normalize_filter_text(email_item.get('subject'))
        sender = email_item.get('from', {}).get('emailAddress', {})
        sender_text = self._normalize_filter_text(f"{sender.get('name', '')} {sender.get('address', '')}")
        attachment_text = self._normalize_filter_text(' '.join(attachment_names or []))
        return filter_text in subject or filter_text in sender_text or filter_text in attachment_text
    
    def get_emails(self, *, folders=None, limit=None, known_messages=None):
        """Obtém e-mails desde o checkpoint persistente da última execução bem-sucedida."""
        try:
            logger.info(" Iniciando leitura de e-mails...")
            
            date_filter = self._received_since_filter()
            logger.info(f" Janela de leitura iniciada em: {date_filter}")
            limit = self.max_messages if limit is None else limit
            
            headers = self._immutable_headers()
            params = {
                '$filter': f"receivedDateTime ge {date_filter} and hasAttachments eq true",
                '$select': 'id,subject,from,receivedDateTime,hasAttachments,parentFolderId',
                '$orderby': 'receivedDateTime desc',
                '$top': min(999, max(50, limit)) if known_messages else min(999, limit or 999)
            }

            emails = []

            for folder_name in folders if folders is not None else self.folder_names:
                folder_id = self._get_folder_id(folder_name)
                if not folder_id:
                    raise RuntimeError(f"Pasta de currículos não encontrada: {folder_name}")

                url = f"{self.mailbox_url}/mailFolders/{quote(folder_id, safe='')}/messages"
                folder_emails = []
                request_params = dict(params)

                while url:
                    response = requests.get(
                        url,
                        headers=headers,
                        params=request_params,
                        timeout=_graph_timeout()
                    )
                    response.raise_for_status()
                    payload = response.json()
                    page = payload.get('value', [])
                    tracked = known_messages([item['id'] for item in page]) if known_messages and page else set()
                    for item in page:
                        if item['id'] in tracked:
                            continue
                        if self.subject_filter and not self._matches_subject_filter(item):
                            if not self._matches_subject_filter(item, self._attachment_names_for_filter(item)):
                                continue
                        folder_emails.append(item)
                    if limit and len(emails) + len(folder_emails) >= limit:
                        break
                    url = payload.get('@odata.nextLink')
                    request_params = None

                if limit:
                    folder_emails = folder_emails[:limit - len(emails)]

                logger.info(f" {len(folder_emails)} e-mails encontrados em {folder_name}")
                emails.extend(folder_emails)
                if limit and len(emails) >= limit:
                    break

            logger.info(f" {len(emails)} e-mails encontrados no total")
            
            return emails
            
        except Exception as e:
            logger.error(f" Erro ao obter e-mails: {e}")
            raise
    
    def _immutable_headers(self):
        return {**self.graph_config.get_headers(), 'Prefer': 'IdType="ImmutableId"'}

    def _message_url(self, email_id):
        return f"{self.mailbox_url}/messages/{quote(email_id, safe='')}"

    def get_message(self, email_id):
        response = requests.get(
            self._message_url(email_id),
            headers=self._immutable_headers(),
            params={'$select': 'id,subject,from,receivedDateTime,hasAttachments,parentFolderId'},
            timeout=_graph_timeout(),
        )
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return response.json()

    def get_email_attachments(self, email_id, *, metadata_only=False):
        url = self._message_url(email_id) + '/attachments'
        headers = self._immutable_headers()
        params = {'$select': 'id,name,size,isInline'} if metadata_only else None
        return self._get_folder_page(url, headers, params=params)

    def _attachment_bytes(self, email_id, attachment_id):
        url = f"{self._message_url(email_id)}/attachments/{quote(attachment_id, safe='')}/$value"
        with requests.get(url, headers=self._immutable_headers(), timeout=_graph_timeout(), stream=True) as response:
            response.raise_for_status()
            content = bytearray()
            for chunk in response.iter_content(chunk_size=64 * 1024):
                content.extend(chunk)
                if len(content) > MAX_ATTACHMENT_BYTES:
                    raise ValueError("Anexo excede o limite de tamanho.")
        if not content:
            raise ValueError("Anexo sem conteúdo.")
        return bytes(content)

    def _local_file(self, filename, content, scratch):
        # A private filename for each attachment also prevents collisions inside a batch.
        path = Path(scratch) / (uuid4().hex + obter_extensao(filename))
        path.write_bytes(content)
        return str(path)

    @staticmethod
    def _result(filename, key, status=None, reason="", *, retryable=False, path=None):
        return {
            'filename': filename, 'attachment_key': key, 'path': path, 'status': status,
            'tipo_erro': status, 'motivo': reason, 'retryable': retryable,
        }

    def _embedded_files(self, filename, key, raw, scratch, can_skip):
        message = BytesParser(policy=policy.default).parsebytes(raw)
        files = []
        for part_index, part in enumerate(message.walk()):
            inner_name = part.get_filename() or ''
            if obter_extensao(inner_name) not in CV_EXTENSIONS:
                continue
            inner_key = f"{key}/{part_index}"
            if can_skip(inner_key):
                files.append(self._result(inner_name, inner_key, 'ja_verificado'))
                continue
            content = part.get_payload(decode=True)
            if not content:
                files.append(self._result(inner_name, inner_key, 'arquivo_invalido', 'Anexo interno sem conteúdo.'))
                continue
            files.append(self._result(inner_name, inner_key, path=self._local_file(inner_name, content, scratch)))
        return files or [self._result(filename, key, 'eml_sem_anexo_valido', 'Mensagem anexada sem currículo no formato aceito.')]

    def files_for_message(self, message, scratch, can_skip=lambda key: False):
        email_id = message['id']
        base = {
            'source': 'email', 'email_id': email_id,
            'email_subject': message.get('subject') or '',
            'email_date': message.get('receivedDateTime') or '',
            'sender': (message.get('from') or {}).get('emailAddress') or {},
        }
        try:
            attachments = self.get_email_attachments(email_id, metadata_only=True)
        except Exception:
            return [{**base, **self._result('', 'inventario', 'falha_leitura_anexos',
                                          'Não foi possível listar todos os anexos.', retryable=True)}]

        files = []
        for index, attachment in enumerate(attachments):
            filename = attachment.get('name') or 'arquivo'
            suffix = obter_extensao(filename)
            kind = attachment.get('@odata.type', '').rsplit('.', 1)[-1]
            nested = kind == 'itemAttachment' or suffix == '.eml'
            if attachment.get('isInline') or (suffix not in CV_EXTENSIONS and not nested):
                continue
            attachment_id = attachment.get('id')
            key = 'anexo:' + str(attachment_id or index)
            if not attachment_id:
                files.append(self._result(filename, key, 'falha_download_anexo', 'Anexo sem identificador do Outlook.', retryable=True))
                continue
            if not nested and can_skip(key):
                files.append(self._result(filename, key, 'ja_verificado'))
                continue
            if kind == 'referenceAttachment' or int(attachment.get('size') or 0) > MAX_ATTACHMENT_BYTES:
                files.append(self._result(filename, key, 'arquivo_invalido', 'Anexo de referência ou acima do limite de tamanho.'))
                continue
            try:
                raw = self._attachment_bytes(email_id, attachment_id)
                if nested:
                    files.extend(self._embedded_files(filename, key, raw, scratch, can_skip))
                else:
                    files.append(self._result(filename, key, path=self._local_file(filename, raw, scratch)))
            except (OSError, requests.RequestException):
                files.append(self._result(filename, key, 'falha_download_anexo', 'Falha ao baixar ou guardar o anexo.', retryable=True))
            except ValueError:
                files.append(self._result(filename, key, 'arquivo_invalido', 'Anexo vazio, incompleto ou acima do limite.'))
        if not files:
            files.append(self._result('', 'inventario', 'sem_curriculo', 'E-mail sem anexo PDF, DOC ou DOCX.'))
        return [{**base, **file_info} for file_info in files]

    def process_emails(self):
        files = []
        for message in self.get_emails():
            files.extend(self.files_for_message(message, FileHandler.get_temp_folder()))
        return files

    def move_email(self, email_id, destination_folder_name, *, current_folder_id=None):
        """Só confirma a movimentação ao identificar a pasta de destino do item."""
        try:
            folder_id = self._get_folder_id(destination_folder_name)
            if not folder_id:
                return False
            if current_folder_id == folder_id:
                return True
            response = requests.post(
                self._message_url(email_id) + '/move',
                headers=self._immutable_headers(),
                json={'destinationId': folder_id},
                timeout=_graph_timeout(),
            )
            if response.ok and response.json().get('parentFolderId') == folder_id:
                return True
            item = self.get_message(email_id)
            return bool(item and item.get('parentFolderId') == folder_id)
        except (requests.RequestException, ValueError):
            # A failure does not advance the journal to a successful Outlook state.
            return False


def process_emails():
    """Função auxiliar para o leitor de anexos."""
    return EmailReader().process_emails()
