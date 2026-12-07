from abc import ABC, abstractmethod
from urllib.parse import quote
from sqlalchemy.orm import Session

from .models import Notification


class Notifier(ABC):
    """Pluggable notification interface for Fiesta."""

    @abstractmethod
    def notify(self, db: Session, notif_type: str, message: str) -> Notification:
        ...

    @staticmethod
    def build_whatsapp_link(message: str, phone: str | None = None) -> str:
        encoded = quote(message)
        if phone:
            digits = "".join(ch for ch in phone if ch.isdigit())
            return f"https://wa.me/{digits}?text={encoded}"
        return f"https://wa.me/?text={encoded}"


class InAppNotifier(Notifier):
    """Default notifier: persists in-app notifications and relies on wa.me links."""

    def notify(self, db: Session, notif_type: str, message: str) -> Notification:
        notif = Notification(type=notif_type, message=message, is_read=False)
        db.add(notif)
        db.commit()
        db.refresh(notif)
        return notif


class WhatsAppBusinessNotifier(Notifier):
    """
    Stub for future WhatsApp Business Cloud API integration.
    Configure WHATSAPP_API_TOKEN and WHATSAPP_PHONE_NUMBER_ID via env vars
    when ready to send automated messages without clicking wa.me links.
    """

    def notify(self, db: Session, notif_type: str, message: str) -> Notification:
        # Fallback to in-app notification until WhatsApp Business API is wired
        notif = Notification(type=notif_type, message=message, is_read=False)
        db.add(notif)
        db.commit()
        db.refresh(notif)
        return notif


notifier: Notifier = InAppNotifier()
