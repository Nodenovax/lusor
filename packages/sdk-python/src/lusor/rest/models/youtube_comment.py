from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="YoutubeComment")


@_attrs_define
class YoutubeComment:
    """
    Attributes:
        id (str):
        author (str):
        author_channel_id (None | str):
        text (str):
        likes_text (None | str):
        reply_count_text (None | str):
        published_text (None | str):
        is_pinned (bool):
    """

    id: str
    author: str
    author_channel_id: None | str
    text: str
    likes_text: None | str
    reply_count_text: None | str
    published_text: None | str
    is_pinned: bool
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        id = self.id

        author = self.author

        author_channel_id: None | str
        author_channel_id = self.author_channel_id

        text = self.text

        likes_text: None | str
        likes_text = self.likes_text

        reply_count_text: None | str
        reply_count_text = self.reply_count_text

        published_text: None | str
        published_text = self.published_text

        is_pinned = self.is_pinned

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "id": id,
                "author": author,
                "authorChannelId": author_channel_id,
                "text": text,
                "likesText": likes_text,
                "replyCountText": reply_count_text,
                "publishedText": published_text,
                "isPinned": is_pinned,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        id = d.pop("id")

        author = d.pop("author")

        def _parse_author_channel_id(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        author_channel_id = _parse_author_channel_id(d.pop("authorChannelId"))

        text = d.pop("text")

        def _parse_likes_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        likes_text = _parse_likes_text(d.pop("likesText"))

        def _parse_reply_count_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        reply_count_text = _parse_reply_count_text(d.pop("replyCountText"))

        def _parse_published_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        published_text = _parse_published_text(d.pop("publishedText"))

        is_pinned = d.pop("isPinned")

        youtube_comment = cls(
            id=id,
            author=author,
            author_channel_id=author_channel_id,
            text=text,
            likes_text=likes_text,
            reply_count_text=reply_count_text,
            published_text=published_text,
            is_pinned=is_pinned,
        )

        youtube_comment.additional_properties = d
        return youtube_comment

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
