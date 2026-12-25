"""Book a StayBook reservation using the current UI snapshot for each tap."""

import re

RESOURCE = "com.staybook.app:id/"
HOTEL = "Harborview Hotel"


def _tap(device, screen, resource, text=None):
    matches = [
        el for el in screen["elements"]
        if el["res"] == RESOURCE + resource
        and (text is None or el["text"] == text)
        and el["clickable"] and el["enabled"]
    ]
    if len(matches) != 1:
        raise RuntimeError(f"Expected one available {resource}, found {len(matches)}")

    result = device.tap({"ref": matches[0]["ref"], "seq": screen["seq"]})
    if not result["ok"]:
        raise RuntimeError(f"Tap on {resource} failed: {result.get('reason')}")
    return device.snapshot()


def _text(screen, resource):
    for el in screen["elements"]:
        if el["res"] == RESOURCE + resource:
            return el["text"]
    raise ValueError(f"Missing {resource} on {screen['name']}")


def _dollars(screen, resource):
    match = re.search(r"\$([0-9]+(?:,[0-9]{3})*)(?![\d,.])", _text(screen, resource))
    if not match:
        raise ValueError(f"Expected a whole-dollar amount in {resource}")
    return int(match[1].replace(",", ""))


def book_stay(device):
    results = _tap(device, device.snapshot(), "promo_dismiss")
    filtered = _tap(device, results, "chip_free_cancel")
    rooms = _tap(device, filtered, "hotel_card_title", HOTEL)
    checkout = _tap(device, rooms, "btn_book")

    hotel = _text(checkout, "checkout_hotel")
    room, _, dates = _text(checkout, "checkout_room").rpartition(", ")
    if hotel != HOTEL or not room or dates != _text(results, "search_dates"):
        raise ValueError("Unexpected hotel, room or stay dates at checkout")
    stay = re.search(r"\((\d+) nights?\)$", dates)
    if not stay:
        raise ValueError("Missing stay length at checkout")

    subtotal = _dollars(checkout, "room_subtotal")
    taxes = _dollars(checkout, "taxes_and_fees")
    total = subtotal + taxes

    receipt = _tap(device, checkout, "btn_confirm")
    if _dollars(receipt, "confirm_grand_total") != total:
        raise ValueError("Charged total differs from the checkout total")
    code = _text(receipt, "confirm_code").partition("#")[2].strip()
    if not code:
        raise ValueError("Missing confirmation code")

    return {
        "hotel": hotel,
        "room": room,
        "nights": int(stay[1]),
        "room_subtotal_usd": subtotal,
        "taxes_usd": taxes,
        "total_usd": total,
        "confirmation_code": code,
    }