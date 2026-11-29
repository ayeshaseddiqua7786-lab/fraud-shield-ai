import os
from typing import Any
from google.cloud.firestore import FieldFilter, Query


class CloudStore:
    def __init__(self) -> None:
        self._db = None

    @property
    def available(self) -> bool:
        return bool(os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON") or os.getenv("GOOGLE_APPLICATION_CREDENTIALS"))

    def _connect(self):
        if self._db is not None:
            return self._db
        if not self.available:
            return None
        try:
            from google.cloud import firestore
            self._db = firestore.Client()
            return self._db
        except Exception:
            return None

    def put_profile(self, uid: str, data: dict[str, Any]) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).set(data, merge=True)
        return True

    def get_profile(self, uid: str) -> dict[str, Any] | None:
        db = self._connect()
        if db is None:
            return None
        doc = db.collection("users").document(uid).get()
        return doc.to_dict() if doc.exists else None

    def add_scan(self, uid: str, scan_id: str, data: dict[str, Any]) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).collection("scans").document(scan_id).set(data)
        return True

    def list_scans(self, uid: str, limit: int = 50, scan_type: str | None = None) -> list[dict[str, Any]]:
        db = self._connect()
        if db is None:
            return []
        query = db.collection("users").document(uid).collection("scans")
        if scan_type:
            query = query.where(filter=FieldFilter("type", "==", scan_type))
        docs = query.order_by("created_at", direction=Query.DESCENDING).limit(limit).stream()
        return [{"id": doc.id, **doc.to_dict()} for doc in docs]

    def delete_scan(self, uid: str, scan_id: str) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).collection("scans").document(scan_id).delete()
        return True

    def clear_scans(self, uid: str) -> bool:
        db = self._connect()
        if db is None:
            return False
        coll = db.collection("users").document(uid).collection("scans")
        for doc in coll.stream():
            doc.reference.delete()
        return True

    def set_preference(self, uid: str, data: dict[str, Any]) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).collection("preferences").document("main").set(data, merge=True)
        return True

    def get_preference(self, uid: str) -> dict[str, Any]:
        db = self._connect()
        if db is None:
            return {}
        doc = db.collection("users").document(uid).collection("preferences").document("main").get()
        return doc.to_dict() if doc.exists else {}

    def set_connected_account(self, uid: str, provider: str, data: dict[str, Any]) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).collection("connected_accounts").document(provider).set(data, merge=True)
        return True

    def get_connected_account(self, uid: str, provider: str) -> dict[str, Any]:
        db = self._connect()
        if db is None:
            return {}
        doc = db.collection("users").document(uid).collection("connected_accounts").document(provider).get()
        return doc.to_dict() if doc.exists else {}

    def delete_connected_account(self, uid: str, provider: str) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).collection("connected_accounts").document(provider).delete()
        return True

    def add_notification(self, uid: str, notification_id: str, data: dict[str, Any]) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).collection("notifications").document(notification_id).set(data)
        return True

    def list_notifications(self, uid: str, limit: int = 50) -> list[dict[str, Any]]:
        db = self._connect()
        if db is None:
            return []
        docs = db.collection("users").document(uid).collection("notifications").order_by("created_at", direction=Query.DESCENDING).limit(limit).stream()
        return [{"id": doc.id, **doc.to_dict()} for doc in docs]

    def mark_notification_read(self, uid: str, notification_id: str) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).collection("notifications").document(notification_id).set({"read": True}, merge=True)
        return True

    def delete_notification(self, uid: str, notification_id: str) -> bool:
        db = self._connect()
        if db is None:
            return False
        db.collection("users").document(uid).collection("notifications").document(notification_id).delete()
        return True


cloud_store = CloudStore()
