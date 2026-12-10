"""Persist the decision for each attachment before classifying its Outlook message."""

from datetime import datetime, timedelta, timezone
from hashlib import sha256
from uuid import uuid4

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError


LEASE = timedelta(minutes=55)
MAX_ATTEMPTS = 4


def attachment_key(value):
    return sha256(str(value).encode("utf-8")).hexdigest()


class EmailProcessingJournal:
    def __init__(self, database, mailbox, run_id=None):
        self.mailbox = mailbox.casefold()
        self.run_id = run_id or str(uuid4())
        self.collection = database["cvEmailProcessing"]
        self.collection.create_index([("mailbox", 1), ("status", 1), ("retryAt", 1)])

    def pending(self, limit):
        now = datetime.now(timezone.utc)
        return list(self.collection.find({
            "mailbox": self.mailbox,
            "status": {"$in": ["processando", "repetir"]},
            "retryAt": {"$lte": now},
            "leaseUntil": {"$lte": now},
        }, {"emailId": 1, "subject": 1, "receivedAt": 1}).sort("retryAt", 1).limit(limit))

    def known_messages(self, email_ids):
        keys = [attachment_key(self.mailbox + ":" + email_id) for email_id in email_ids]
        return {row["emailId"] for row in self.collection.find({"_id": {"$in": keys}}, {"emailId": 1})}

    def deferred_messages(self, email_ids):
        now = datetime.now(timezone.utc)
        keys = [attachment_key(self.mailbox + ":" + email_id) for email_id in email_ids]
        query = {
            "_id": {"$in": keys},
            "$or": [
                {"leaseUntil": {"$gt": now}},
                {"status": "repetir", "retryAt": {"$gt": now}},
                {"status": "revisao", "error": "pasta_outlook_nao_confirmada"},
            ],
        }
        return {row["emailId"] for row in self.collection.find(query, {"emailId": 1})}

    def claim(self, message):
        now = datetime.now(timezone.utc)
        email_id = message["id"]
        key = attachment_key(self.mailbox + ":" + email_id)
        try:
            return self.collection.find_one_and_update(
                {
                    "_id": key,
                    "$or": [
                        {"leaseUntil": {"$lte": now}},
                        {"leaseUntil": {"$exists": False}},
                    ],
                },
                {
                    "$setOnInsert": {
                        "mailbox": self.mailbox,
                        "emailId": email_id,
                        "createdAt": now,
                        "attachments": {},
                        "fromArchive": bool(message.get("fromArchive")),
                    },
                    "$set": {
                        "subject": message.get("subject") or "",
                        "receivedAt": message.get("receivedDateTime") or "",
                        "status": "processando",
                        "runId": self.run_id,
                        "updatedAt": now,
                        "retryAt": now,
                        "leaseUntil": now + LEASE,
                    },
                    "$inc": {"executions": 1},
                },
                upsert=True,
                return_document=ReturnDocument.AFTER,
            )
        except DuplicateKeyError:
            # A different run is working on the same immutable message ID.
            return None

    def _update(self, message, fields):
        result = self.collection.update_one(
            {"_id": message["_id"], "runId": self.run_id, "status": "processando"},
            {"$set": fields},
        )
        if not result.matched_count:
            raise RuntimeError("Reserva do e-mail perdida antes de registrar o resultado.")

    def record(self, message, file_info, status, **details):
        now = datetime.now(timezone.utc)
        key = attachment_key(file_info["attachment_key"])
        previous = message["attachments"].get(key, {})
        attempts = previous.get("attempts", 0) + int(status in {"repetir", "revisao"})
        values = {
            **previous,
            **details,
            "status": status,
            "filename": file_info.get("filename") or "",
            "attempts": attempts,
            "updatedAt": now,
            "runId": self.run_id,
        }
        if status == "repetir" and attempts >= MAX_ATTEMPTS:
            values["status"] = "revisao"
        self._update(message, {
            f"attachments.{key}": values,
            "updatedAt": now,
            "leaseUntil": now + LEASE,
        })
        message["attachments"][key] = values
        return values

    def finish(self, message, status, folder, error=""):
        now = datetime.now(timezone.utc)
        retry_at = now + timedelta(minutes=15) if status == "repetir" else None
        self._update(message, {
            "status": status,
            "folder": folder,
            "error": error,
            "leaseUntil": now,
            "updatedAt": now,
            "retryAt": retry_at,
        })
