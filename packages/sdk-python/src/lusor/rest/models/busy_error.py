from enum import StrEnum


class BusyError(StrEnum):
    CAP_BUSY = "cap_busy"
    DEVICE_BUSY = "device_busy"
    RATE_LIMITED = "rate_limited"
    RATE_LIMIT_EXCEEDED = "rate_limit_exceeded"
    REFUND_PENDING = "refund_pending"
    REPLACE_LIMIT = "replace_limit"
    ROTATE_COOLDOWN = "rotate_cooldown"

    def __str__(self) -> str:
        return str(self.value)

    # Modified by Lusor: a value the API adds later parses as a member of its own instead of raising.
    @classmethod
    def _missing_(cls, value: object) -> "BusyError | None":
        if not isinstance(value, str):
            return None
        member = str.__new__(cls, value)
        member._name_ = value
        member._value_ = value
        return member
