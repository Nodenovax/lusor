from enum import StrEnum


class DevicePrepaidBillingStatus(StrEnum):
    ACTIVE = "active"
    MANUAL_HOLD = "manual_hold"
    PAUSED_GRACE = "paused_grace"
    PROVISIONING = "provisioning"
    RELEASED = "released"
    RELEASING = "releasing"

    def __str__(self) -> str:
        return str(self.value)

    # Modified by Lusor: a value the API adds later parses as a member of its own instead of raising.
    @classmethod
    def _missing_(cls, value: object) -> "DevicePrepaidBillingStatus | None":
        if not isinstance(value, str):
            return None
        member = str.__new__(cls, value)
        member._name_ = value
        member._value_ = value
        return member
