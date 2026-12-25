from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

if TYPE_CHECKING:
    from ..models.google_play_review_reply import GooglePlayReviewReply


T = TypeVar("T", bound="GooglePlayReview")


@_attrs_define
class GooglePlayReview:
    """
    Attributes:
        id (str):
        author (str):
        avatar_url (None | str):
        rating (int):
        body (str):
        thumbs_up_count (int):
        version (None | str):
        created_at (None | str):
        reply (GooglePlayReviewReply | None):
    """

    id: str
    author: str
    avatar_url: None | str
    rating: int
    body: str
    thumbs_up_count: int
    version: None | str
    created_at: None | str
    reply: GooglePlayReviewReply | None
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        from ..models.google_play_review_reply import GooglePlayReviewReply  # noqa: PLC0415

        id = self.id

        author = self.author

        avatar_url: None | str
        avatar_url = self.avatar_url

        rating = self.rating

        body = self.body

        thumbs_up_count = self.thumbs_up_count

        version: None | str
        version = self.version

        created_at: None | str
        created_at = self.created_at

        reply: dict[str, Any] | None
        if isinstance(self.reply, GooglePlayReviewReply):
            reply = self.reply.to_dict()
        else:
            reply = self.reply

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "id": id,
                "author": author,
                "avatarUrl": avatar_url,
                "rating": rating,
                "body": body,
                "thumbsUpCount": thumbs_up_count,
                "version": version,
                "createdAt": created_at,
                "reply": reply,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.google_play_review_reply import GooglePlayReviewReply  # noqa: PLC0415

        d = dict(src_dict)
        id = d.pop("id")

        author = d.pop("author")

        def _parse_avatar_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        avatar_url = _parse_avatar_url(d.pop("avatarUrl"))

        rating = d.pop("rating")

        body = d.pop("body")

        thumbs_up_count = d.pop("thumbsUpCount")

        def _parse_version(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        version = _parse_version(d.pop("version"))

        def _parse_created_at(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        created_at = _parse_created_at(d.pop("createdAt"))

        def _parse_reply(data: object) -> GooglePlayReviewReply | None:
            if data is None:
                return data
            try:
                if not isinstance(data, dict):
                    raise TypeError()
                reply_type_0 = GooglePlayReviewReply.from_dict(data)

                return reply_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(GooglePlayReviewReply | None, data)

        reply = _parse_reply(d.pop("reply"))

        google_play_review = cls(
            id=id,
            author=author,
            avatar_url=avatar_url,
            rating=rating,
            body=body,
            thumbs_up_count=thumbs_up_count,
            version=version,
            created_at=created_at,
            reply=reply,
        )

        google_play_review.additional_properties = d
        return google_play_review

    @property
    def additional_keys(self) -> list[str]:
        return list(self.additional_properties.keys())

    def __getitem__(self, key: str) -> Any:
        return self.additional_properties[key]

    def __setitem__(self, key: str, value: Any) -> None:
        self.additional_properties[key] = value

    def __delitem__(self, key: str) -> None:
        del self.additional_properties[key]

    def __contains__(self, key: str) -> bool:
        return key in self.additional_properties
