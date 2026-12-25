from enum import StrEnum


class DataReadSource(StrEnum):
    AMAZON = "amazon"
    APPLE_APP_STORE = "apple_app_store"
    GOOGLE_MAPS = "google_maps"
    GOOGLE_PLAY = "google_play"
    GOOGLE_SHOPPING = "google_shopping"
    INSTAGRAM = "instagram"
    TIKTOK = "tiktok"
    X = "x"
    YOUTUBE = "youtube"

    def __str__(self) -> str:
        return str(self.value)

    # Modified by Lusor: a value the API adds later parses as a member of its own instead of raising.
    @classmethod
    def _missing_(cls, value: object) -> "DataReadSource | None":
        if not isinstance(value, str):
            return None
        member = str.__new__(cls, value)
        member._name_ = value
        member._value_ = value
        return member
