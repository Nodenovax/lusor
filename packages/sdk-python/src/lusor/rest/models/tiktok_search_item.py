from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

if TYPE_CHECKING:
    from ..models.tiktok_search_music import TiktokSearchMusic
    from ..models.tiktok_video_stats import TiktokVideoStats


T = TypeVar("T", bound="TiktokSearchItem")


@_attrs_define
class TiktokSearchItem:
    """
    Attributes:
        video_id (str):
        caption (str):
        duration_seconds (int | None):
        hashtags (list[str]):
        music (None | TiktokSearchMusic):
        author_handle (None | str):
        author_nickname (None | str):
        author_avatar_url (None | str):
        author_followers (int | None):
        stats (TiktokVideoStats):
        cover_url (None | str):
        play_url (None | str):
        created_at (None | str):
        web_url (str):
        app_url (str):
    """

    video_id: str
    caption: str
    duration_seconds: int | None
    hashtags: list[str]
    music: None | TiktokSearchMusic
    author_handle: None | str
    author_nickname: None | str
    author_avatar_url: None | str
    author_followers: int | None
    stats: TiktokVideoStats
    cover_url: None | str
    play_url: None | str
    created_at: None | str
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        from ..models.tiktok_search_music import TiktokSearchMusic  # noqa: PLC0415

        video_id = self.video_id

        caption = self.caption

        duration_seconds: int | None
        duration_seconds = self.duration_seconds

        hashtags = self.hashtags

        music: dict[str, Any] | None
        if isinstance(self.music, TiktokSearchMusic):
            music = self.music.to_dict()
        else:
            music = self.music

        author_handle: None | str
        author_handle = self.author_handle

        author_nickname: None | str
        author_nickname = self.author_nickname

        author_avatar_url: None | str
        author_avatar_url = self.author_avatar_url

        author_followers: int | None
        author_followers = self.author_followers

        stats = self.stats.to_dict()

        cover_url: None | str
        cover_url = self.cover_url

        play_url: None | str
        play_url = self.play_url

        created_at: None | str
        created_at = self.created_at

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "videoId": video_id,
                "caption": caption,
                "durationSeconds": duration_seconds,
                "hashtags": hashtags,
                "music": music,
                "authorHandle": author_handle,
                "authorNickname": author_nickname,
                "authorAvatarUrl": author_avatar_url,
                "authorFollowers": author_followers,
                "stats": stats,
                "coverUrl": cover_url,
                "playUrl": play_url,
                "createdAt": created_at,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.tiktok_search_music import TiktokSearchMusic  # noqa: PLC0415
        from ..models.tiktok_video_stats import TiktokVideoStats  # noqa: PLC0415

        d = dict(src_dict)
        video_id = d.pop("videoId")

        caption = d.pop("caption")

        def _parse_duration_seconds(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        duration_seconds = _parse_duration_seconds(d.pop("durationSeconds"))

        hashtags = cast(list[str], d.pop("hashtags"))

        def _parse_music(data: object) -> None | TiktokSearchMusic:
            if data is None:
                return data
            try:
                if not isinstance(data, dict):
                    raise TypeError()
                music_type_0 = TiktokSearchMusic.from_dict(data)

                return music_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(None | TiktokSearchMusic, data)

        music = _parse_music(d.pop("music"))

        def _parse_author_handle(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        author_handle = _parse_author_handle(d.pop("authorHandle"))

        def _parse_author_nickname(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        author_nickname = _parse_author_nickname(d.pop("authorNickname"))

        def _parse_author_avatar_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        author_avatar_url = _parse_author_avatar_url(d.pop("authorAvatarUrl"))

        def _parse_author_followers(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        author_followers = _parse_author_followers(d.pop("authorFollowers"))

        stats = TiktokVideoStats.from_dict(d.pop("stats"))

        def _parse_cover_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        cover_url = _parse_cover_url(d.pop("coverUrl"))

        def _parse_play_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        play_url = _parse_play_url(d.pop("playUrl"))

        def _parse_created_at(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        created_at = _parse_created_at(d.pop("createdAt"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        tiktok_search_item = cls(
            video_id=video_id,
            caption=caption,
            duration_seconds=duration_seconds,
            hashtags=hashtags,
            music=music,
            author_handle=author_handle,
            author_nickname=author_nickname,
            author_avatar_url=author_avatar_url,
            author_followers=author_followers,
            stats=stats,
            cover_url=cover_url,
            play_url=play_url,
            created_at=created_at,
            web_url=web_url,
            app_url=app_url,
        )

        tiktok_search_item.additional_properties = d
        return tiktok_search_item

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
