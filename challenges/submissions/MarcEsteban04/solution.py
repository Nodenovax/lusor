"""Book the requested stay using fresh StayBook snapshots."""

import re
from decimal import Decimal


def _element(screen, resource, *, text=None, actionable=False):
    matches = [
        el for el in screen["elements"]
        if el["res"] == f'{screen["app"]}:id/{resource}'
        and (text is None or el["text"] == text)
        and (not actionable or (el["enabled"] and el["clickable"]))
    ]
    if len(matches) != 1:
        raise ValueError(f'Expected one {resource} on {screen["name"]}, got {len(matches)}')
    return matches[0]


def _tap(device, screen, resource, text=None):
    el = _element(screen, resource, text=text, actionable=True)
    result = device.tap({"ref": el["ref"], "seq": screen["seq"]})
    if not result["ok"]:
        raise RuntimeError(f'{resource} tap failed: {result.get("reason")}')
    return device.snapshot()


def _read(screen, resource, pattern):
    text = _element(screen, resource)["text"]
    match = re.search(pattern, text)
    if not match:
        raise ValueError(f"Unexpected {resource} text: {text!r}")
    return match.group(1)


def _usd(screen, resource):
    amount = _read(screen, resource, r"\$(\d+(?:,\d{3})*(?:\.\d{2})?)(?![.,\d])")
    return Decimal(amount.replace(",", ""))


def book_stay(device):
    hotel = "Harborview Hotel"
    search = _tap(device, device.snapshot(), "promo_dismiss")
    filtered = _tap(device, search, "chip_free_cancel", "Free cancellation")
    rooms = _tap(device, filtered, "hotel_card_title", hotel)
    checkout = _tap(device, rooms, "btn_book", "Book")

    _element(checkout, "checkout_hotel", text=hotel)
    room = _read(checkout, "checkout_room", r"^(.+?), ")
    nights = int(_read(checkout, "checkout_room", r"\((\d+) nights?\)"))
    subtotal = _usd(checkout, "room_subtotal")
    taxes = _usd(checkout, "taxes_and_fees")
    total = subtotal + taxes

    receipt = _tap(device, checkout, "btn_confirm")
    _element(receipt, "confirm_hotel", text=hotel)
    if _usd(receipt, "confirm_grand_total") != total:
        raise ValueError("Confirmed charge differs from checkout subtotal plus taxes")

    return {
        "hotel": hotel,
        "room": room,
        "nights": nights,
        "room_subtotal_usd": float(subtotal),
        "taxes_usd": float(taxes),
        "total_usd": float(total),
        "confirmation_code": _read(receipt, "confirm_code", r"#([A-Z0-9-]+)"),
    }
