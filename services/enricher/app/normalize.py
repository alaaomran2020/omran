"""Price/text normalization helpers (Arabic/English)."""
from __future__ import annotations

import re

# Arabic-Indic (٠-٩) and Eastern Arabic (۰-۹) digits -> Latin
_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_CURRENCY_RE = re.compile(
    r"(?P<amount>[+-]?\d[\d,.\s]*)\s*(?P<cur>ج\.?م|جنية|جنيه|EGP|E\.?£|LE|\$|USD|€|EUR|SAR|ر\.س|د\.إ|AED|KWD|د\.ك)",
    re.IGNORECASE,
)


def normalize_digits(value: str) -> str:
    return value.translate(_ARABIC_DIGITS)


def extract_price(text: str) -> tuple[float | None, str | None]:
    """Return (amount, currency) from mixed AR/EN text, or (None, None)."""
    m = _CURRENCY_RE.search(normalize_digits(text))
    if not m:
        return None, None
    amount = float(re.sub(r"[^\d.]", "", m.group("amount")))
    return amount, m.group("cur").upper()


def normalize_price_and_text(event: dict) -> dict:
    """Deterministic fallback used when the LLM price confidence is low."""
    caption = (event.get("draft") or {}).get("description") or ""
    amount, currency = extract_price(caption)
    return {"price": amount, "currency": currency, "normalized_at": event.get("postId")}
