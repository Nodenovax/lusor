from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="TiktokProfileData")


@_attrs_define
class TiktokProfileData:
    """
    Attributes:
        id (str):
        unique_id (str):
        nickname (str):
        bio (str):
        verified (bool):
        private_account (bool):
        avatar_url (None | str):
        follower_count (int | None):
        following_count (int | None):
        heart_count (int | None):
        video_count (int | None):
        region (None | str):
        bio_link (None | str):
        web_url (str):
        app_url (str):
    """

    id: str
    unique_id: str
    nickname: str
    bio: str
    verified: bool
    private_account: bool
    avatar_url: None | str
    follower_count: int | None
    following_count: int | None
    heart_count: int | None
    video_count: int | None
    region: None | str
    bio_link: None | str
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        id = self.id

        unique_id = self.unique_id

        nickname = self.nickname

        bio = self.bio

        verified = self.verified

        private_account = self.private_account

        avatar_url: None | str
        avatar_url = self.avatar_url

        follower_count: int | None
        follower_count = self.follower_count

        following_count: int | None
        following_count = self.following_count

        heart_count: int | None
        heart_count = self.heart_count

        video_count: int | None
        video_count = self.video_count

        region: None | str
        region = self.region

        bio_link: None | str
        bio_link = self.bio_link

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "id": id,
                "uniqueId": unique_id,
                "nickname": nickname,
                "bio": bio,
                "verified": verified,
                "privateAccount": private_account,
                "avatarUrl": avatar_url,
                "followerCount": follower_count,
                "followingCount": following_count,
                "heartCount": heart_count,
                "videoCount": video_count,
                "region": region,
                "bioLink": bio_link,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        id = d.pop("id")

        unique_id = d.pop("uniqueId")

        nickname = d.pop("nickname")

        bio = d.pop("bio")

        verified = d.pop("verified")

        private_account = d.pop("privateAccount")

        def _parse_avatar_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        avatar_url = _parse_avatar_url(d.pop("avatarUrl"))

        def _parse_follower_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        follower_count = _parse_follower_count(d.pop("followerCount"))

        def _parse_following_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        following_count = _parse_following_count(d.pop("followingCount"))

        def _parse_heart_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        heart_count = _parse_heart_count(d.pop("heartCount"))

        def _parse_video_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        video_count = _parse_video_count(d.pop("videoCount"))

        def _parse_region(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        region = _parse_region(d.pop("region"))

        def _parse_bio_link(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        bio_link = _parse_bio_link(d.pop("bioLink"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        tiktok_profile_data = cls(
            id=id,
            unique_id=unique_id,
            nickname=nickname,
            bio=bio,
            verified=verified,
            private_account=private_account,
            avatar_url=avatar_url,
            follower_count=follower_count,
            following_count=following_count,
            heart_count=heart_count,
            video_count=video_count,
            region=region,
            bio_link=bio_link,
            web_url=web_url,
            app_url=app_url,
        )

        tiktok_profile_data.additional_properties = d
        return tiktok_profile_data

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
