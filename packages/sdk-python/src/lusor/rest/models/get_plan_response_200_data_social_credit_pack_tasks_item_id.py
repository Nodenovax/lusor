from enum import StrEnum


class GetPlanResponse200DataSocialCreditPackTasksItemId(StrEnum):
    GITHUB_STAR = "github_star"
    LINKEDIN_FOLLOW = "linkedin_follow"
    LINKEDIN_LIKE = "linkedin_like"
    X_FOLLOW = "x_follow"
    YOUTUBE_SUBSCRIBE = "youtube_subscribe"

    def __str__(self) -> str:
        return str(self.value)

    # Modified by Lusor: a value the API adds later parses as a member of its own instead of raising.
    @classmethod
    def _missing_(cls, value: object) -> "GetPlanResponse200DataSocialCreditPackTasksItemId | None":
        if not isinstance(value, str):
            return None
        member = str.__new__(cls, value)
        member._name_ = value
        member._value_ = value
        return member
