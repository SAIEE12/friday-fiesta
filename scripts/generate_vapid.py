"""Generate a fresh VAPID keypair for Web Push."""
from pywebpush import webpush  # noqa: F401
from py_vapid import Vapid

v = Vapid()
v.generate_keys()
print("VAPID_PUBLIC_KEY=" + v.public_key_urlsafe)
print("VAPID_PRIVATE_KEY=" + v.private_key_urlsafe)
