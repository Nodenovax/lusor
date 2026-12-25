from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.tiktok_video_data_source_mode import TiktokVideoDataSourceMode

if TYPE_CHECKING:
    from ..models.tiktok_video_author import TiktokVideoAuthor
    from ..models.tiktok_video_music import TiktokVideoMusic
    from ..models.tiktok_video_stats import TiktokVideoStats


T = TypeVar("T", bound="TiktokVideoData")


@_attrs_define
class TiktokVideoData:
    """
    Attributes:
        video_id (str):
        description (str):
        created_at (None | str):
        duration_seconds (int | None):
        author (TiktokVideoAuthor):
        stats (TiktokVideoStats):
        music (None | TiktokVideoMusic):
        hashtags (list[str]):
        cover_url (None | str):
        source_mode (TiktokVideoDataSourceMode):
        web_url (str):
        app_url (str):
    """

    video_id: str
    description: str
    created_at: None | str
    duration_seconds: int | None
    author: TiktokVideoAuthor
    stats: TiktokVideoStats
    music: None | TiktokVideoMusic
    hashtags: list[str]
    cover_url: None | str
    source_mode: TiktokVideoDataSourceMode
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        from ..models.tiktok_video_music import TiktokVideoMusic  # noqa: PLC0415

        video_id = self.video_id

        description = self.description

        created_at: None | str
        created_at = self.created_at

        duration_seconds: int | None
        duration_seconds = self.duration_seconds

        author = self.author.to_dict()

        stats = self.stats.to_dict()

        music: dict[str, Any] | None
        if isinstance(self.music, TiktokVideoMusic):
            music = self.music.to_dict()
        else:
            music = self.music

        hashtags = self.hashtags

        cover_url: None | str
        cover_url = self.cover_url

        source_mode = self.source_mode.value

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "videoId": video_id,
                "description": description,
                "createdAt": created_at,
                "durationSeconds": duration_seconds,
                "author": author,
                "stats": stats,
                "music": music,
                "hashtags": hashtags,
                "coverUrl": cover_url,
                "sourceMode": source_mode,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.tiktok_video_author import TiktokVideoAuthor  # noqa: PLC0415
        from ..models.tiktok_video_music import TiktokVideoMusic  # noqa: PLC0415
        from ..models.tiktok_video_stats import TiktokVideoStats  # noqa: PLC0415

        d = dict(src_dict)
        video_id = d.pop("videoId")

        description = d.pop("description")

        def _parse_created_at(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        created_at = _parse_created_at(d.pop("createdAt"))

        def _parse_duration_seconds(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        duration_seconds = _parse_duration_seconds(d.pop("durationSeconds"))

        author = TiktokVideoAuthor.from_dict(d.pop("author"))

        stats = TiktokVideoStats.from_dict(d.pop("stats"))

        def _parse_music(data: object) -> None | TiktokVideoMusic:
            if data is None:
                return data
            try:
                if not isinstance(data, dict):
                    raise TypeError()
                music_type_0 = TiktokVideoMusic.from_dict(data)

                return music_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(None | TiktokVideoMusic, data)

        music = _parse_music(d.pop("music"))

        hashtags = cast(list[str], d.pop("hashtags"))

        def _parse_cover_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        cover_url = _parse_cover_url(d.pop("coverUrl"))

        source_mode = TiktokVideoDataSourceMode(d.pop("sourceMode"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        tiktok_video_data = cls(
            video_id=video_id,
            description=description,
            created_at=created_at,
            duration_seconds=duration_seconds,
            author=author,
            stats=stats,
            music=music,
            hashtags=hashtags,
            cover_url=cover_url,
            source_mode=source_mode,
            web_url=web_url,
            app_url=app_url,
        )

        tiktok_video_data.additional_properties = d
        return tiktok_video_data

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
