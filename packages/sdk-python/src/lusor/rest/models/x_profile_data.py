from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

if TYPE_CHECKING:
    from ..models.x_profile_post import XProfilePost


T = TypeVar("T", bound="XProfileData")


@_attrs_define
class XProfileData:
    """
    Attributes:
        handle (str):
        display_name (str):
        bio (str):
        followers (int | None):
        following (int | None):
        posts_count (int | None):
        verified (bool):
        joined (None | str):
        avatar_url (None | str):
        recent_posts (list[XProfilePost]):
        web_url (str):
        app_url (str):
    """

    handle: str
    display_name: str
    bio: str
    followers: int | None
    following: int | None
    posts_count: int | None
    verified: bool
    joined: None | str
    avatar_url: None | str
    recent_posts: list[XProfilePost]
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        handle = self.handle

        display_name = self.display_name

        bio = self.bio

        followers: int | None
        followers = self.followers

        following: int | None
        following = self.following

        posts_count: int | None
        posts_count = self.posts_count

        verified = self.verified

        joined: None | str
        joined = self.joined

        avatar_url: None | str
        avatar_url = self.avatar_url

        recent_posts = []
        for recent_posts_item_data in self.recent_posts:
            recent_posts_item = recent_posts_item_data.to_dict()
            recent_posts.append(recent_posts_item)

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "handle": handle,
                "displayName": display_name,
                "bio": bio,
                "followers": followers,
                "following": following,
                "postsCount": posts_count,
                "verified": verified,
                "joined": joined,
                "avatarUrl": avatar_url,
                "recentPosts": recent_posts,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.x_profile_post import XProfilePost  # noqa: PLC0415

        d = dict(src_dict)
        handle = d.pop("handle")

        display_name = d.pop("displayName")

        bio = d.pop("bio")

        def _parse_followers(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        followers = _parse_followers(d.pop("followers"))

        def _parse_following(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        following = _parse_following(d.pop("following"))

        def _parse_posts_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        posts_count = _parse_posts_count(d.pop("postsCount"))

        verified = d.pop("verified")

        def _parse_joined(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        joined = _parse_joined(d.pop("joined"))

        def _parse_avatar_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        avatar_url = _parse_avatar_url(d.pop("avatarUrl"))

        recent_posts = []
        _recent_posts = d.pop("recentPosts")
        for recent_posts_item_data in _recent_posts:
            recent_posts_item = XProfilePost.from_dict(recent_posts_item_data)

            recent_posts.append(recent_posts_item)

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        x_profile_data = cls(
            handle=handle,
            display_name=display_name,
            bio=bio,
            followers=followers,
            following=following,
            posts_count=posts_count,
            verified=verified,
            joined=joined,
            avatar_url=avatar_url,
            recent_posts=recent_posts,
            web_url=web_url,
            app_url=app_url,
        )

        x_profile_data.additional_properties = d
        return x_profile_data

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
