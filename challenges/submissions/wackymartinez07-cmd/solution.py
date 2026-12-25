"""StayBook offline agent for Lusor's mobile-agent-debug track."""

import re


def _field(screen, name):
    resource = "com.staybook.app:id/" + name
    matches = [e["text"] for e in screen["elements"] if e["res"] == resource]
    if len(matches) != 1:
        raise ValueError(f"Expected one {name} on {screen['name']}")
    return matches[0]


def _tap(device, screen, label):
    choices = [e for e in screen["elements"]
               if e["text"] == label and e["clickable"] and e["enabled"]]
    if len(choices) != 1:
        raise ValueError(f"Expected one available {label!r} on {screen['name']}")
    result = device.tap({"seq": screen["seq"], "ref": choices[0]["ref"]})
    if not result["ok"]:
        raise RuntimeError(f"Tap {label!r} rejected: {result.get('reason')}")
    return device.snapshot()


def _usd(screen, name):
    text = _field(screen, name)
    match = re.search(r"\$(\d+)(?=\s|$)", text)
    if not match:
        raise ValueError(f"Expected whole dollars in {name}: {text!r}")
    return int(match[1])


def book_stay(device):
    target = "Harborview Hotel"
    screen = device.snapshot()
    if any(e["res"].endswith("/promo_dismiss") for e in screen["elements"]):
        screen = _tap(device, screen, "Not now")
    filtered = _tap(device, screen, "Free cancellation")
    if _field(filtered, "chip_free_cancel") != "Free cancellation (Active)":
        raise ValueError("Free cancellation did not activate")

    rooms = _tap(device, filtered, target)
    checkout = _tap(device, rooms, "Book")
    hotel = _field(checkout, "checkout_hotel")
    room, _, dates = _field(checkout, "checkout_room").partition(", ")
    if hotel != target or dates != "Oct 12 to Oct 15 (3 nights)":
        raise ValueError("Unexpected stay at checkout")

    subtotal = _usd(checkout, "room_subtotal")
    taxes = _usd(checkout, "taxes_and_fees")
    total = subtotal + taxes
    confirmed = _tap(device, checkout, "Confirm booking")
    code = re.fullmatch(r"Confirmation #([A-Z0-9-]+)", _field(confirmed, "confirm_code"))
    if (not code or _field(confirmed, "confirm_hotel") != hotel
            or _field(confirmed, "confirm_room") != f"{room}, 3 nights"
            or _usd(confirmed, "confirm_grand_total") != total):
        raise ValueError("Confirmation does not match the reviewed stay")

    return {
        "hotel": hotel,
        "room": room,
        "nights": 3,
        "room_subtotal_usd": subtotal,
        "taxes_usd": taxes,
        "total_usd": total,
        "confirmation_code": code[1],
    }
