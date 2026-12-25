from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="TiktokVideoStats")


@_attrs_define
class TiktokVideoStats:
    """
    Attributes:
        play_count (int | None):
        like_count (int | None):
        comment_count (int | None):
        share_count (int | None):
        bookmark_count (int | None):
    """

    play_count: int | None
    like_count: int | None
    comment_count: int | None
    share_count: int | None
    bookmark_count: int | None
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        play_count: int | None
        play_count = self.play_count

        like_count: int | None
        like_count = self.like_count

        comment_count: int | None
        comment_count = self.comment_count

        share_count: int | None
        share_count = self.share_count

        bookmark_count: int | None
        bookmark_count = self.bookmark_count

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "playCount": play_count,
                "likeCount": like_count,
                "commentCount": comment_count,
                "shareCount": share_count,
                "bookmarkCount": bookmark_count,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)

        def _parse_play_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        play_count = _parse_play_count(d.pop("playCount"))

        def _parse_like_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        like_count = _parse_like_count(d.pop("likeCount"))

        def _parse_comment_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        comment_count = _parse_comment_count(d.pop("commentCount"))

        def _parse_share_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        share_count = _parse_share_count(d.pop("shareCount"))

        def _parse_bookmark_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        bookmark_count = _parse_bookmark_count(d.pop("bookmarkCount"))

        tiktok_video_stats = cls(
            play_count=play_count,
            like_count=like_count,
            comment_count=comment_count,
            share_count=share_count,
            bookmark_count=bookmark_count,
        )

        tiktok_video_stats.additional_properties = d
        return tiktok_video_stats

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
