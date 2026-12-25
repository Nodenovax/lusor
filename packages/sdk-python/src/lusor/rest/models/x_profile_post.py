from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="XProfilePost")


@_attrs_define
class XProfilePost:
    """
    Attributes:
        post_id (None | str):
        text (str):
        created_at (None | str):
        relative_time (None | str):
        is_pinned (bool):
        likes (int | None):
        reposts (int | None):
        replies (int | None):
        bookmarks (int | None):
        views (int | None):
        web_url (str):
        app_url (str):
    """

    post_id: None | str
    text: str
    created_at: None | str
    relative_time: None | str
    is_pinned: bool
    likes: int | None
    reposts: int | None
    replies: int | None
    bookmarks: int | None
    views: int | None
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        post_id: None | str
        post_id = self.post_id

        text = self.text

        created_at: None | str
        created_at = self.created_at

        relative_time: None | str
        relative_time = self.relative_time

        is_pinned = self.is_pinned

        likes: int | None
        likes = self.likes

        reposts: int | None
        reposts = self.reposts

        replies: int | None
        replies = self.replies

        bookmarks: int | None
        bookmarks = self.bookmarks

        views: int | None
        views = self.views

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "postId": post_id,
                "text": text,
                "createdAt": created_at,
                "relativeTime": relative_time,
                "isPinned": is_pinned,
                "likes": likes,
                "reposts": reposts,
                "replies": replies,
                "bookmarks": bookmarks,
                "views": views,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)

        def _parse_post_id(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        post_id = _parse_post_id(d.pop("postId"))

        text = d.pop("text")

        def _parse_created_at(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        created_at = _parse_created_at(d.pop("createdAt"))

        def _parse_relative_time(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        relative_time = _parse_relative_time(d.pop("relativeTime"))

        is_pinned = d.pop("isPinned")

        def _parse_likes(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        likes = _parse_likes(d.pop("likes"))

        def _parse_reposts(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        reposts = _parse_reposts(d.pop("reposts"))

        def _parse_replies(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        replies = _parse_replies(d.pop("replies"))

        def _parse_bookmarks(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        bookmarks = _parse_bookmarks(d.pop("bookmarks"))

        def _parse_views(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        views = _parse_views(d.pop("views"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        x_profile_post = cls(
            post_id=post_id,
            text=text,
            created_at=created_at,
            relative_time=relative_time,
            is_pinned=is_pinned,
            likes=likes,
            reposts=reposts,
            replies=replies,
            bookmarks=bookmarks,
            views=views,
            web_url=web_url,
            app_url=app_url,
        )

        x_profile_post.additional_properties = d
        return x_profile_post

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
