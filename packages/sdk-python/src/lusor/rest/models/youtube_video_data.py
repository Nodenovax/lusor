from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="YoutubeVideoData")


@_attrs_define
class YoutubeVideoData:
    """
    Attributes:
        video_id (str):
        title (str):
        author (None | str):
        channel_id (None | str):
        length_seconds (int | None):
        view_count (int | None):
        is_live (bool):
        is_shorts_eligible (bool):
        keywords (list[str]):
        short_description (str):
        publish_date (None | str):
        upload_date (None | str):
        category (None | str):
        thumbnail_url (None | str):
        caption_languages (list[str]):
        playability_status (str):
        web_url (str):
        app_url (str):
    """

    video_id: str
    title: str
    author: None | str
    channel_id: None | str
    length_seconds: int | None
    view_count: int | None
    is_live: bool
    is_shorts_eligible: bool
    keywords: list[str]
    short_description: str
    publish_date: None | str
    upload_date: None | str
    category: None | str
    thumbnail_url: None | str
    caption_languages: list[str]
    playability_status: str
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        video_id = self.video_id

        title = self.title

        author: None | str
        author = self.author

        channel_id: None | str
        channel_id = self.channel_id

        length_seconds: int | None
        length_seconds = self.length_seconds

        view_count: int | None
        view_count = self.view_count

        is_live = self.is_live

        is_shorts_eligible = self.is_shorts_eligible

        keywords = self.keywords

        short_description = self.short_description

        publish_date: None | str
        publish_date = self.publish_date

        upload_date: None | str
        upload_date = self.upload_date

        category: None | str
        category = self.category

        thumbnail_url: None | str
        thumbnail_url = self.thumbnail_url

        caption_languages = self.caption_languages

        playability_status = self.playability_status

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "videoId": video_id,
                "title": title,
                "author": author,
                "channelId": channel_id,
                "lengthSeconds": length_seconds,
                "viewCount": view_count,
                "isLive": is_live,
                "isShortsEligible": is_shorts_eligible,
                "keywords": keywords,
                "shortDescription": short_description,
                "publishDate": publish_date,
                "uploadDate": upload_date,
                "category": category,
                "thumbnailUrl": thumbnail_url,
                "captionLanguages": caption_languages,
                "playabilityStatus": playability_status,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        video_id = d.pop("videoId")

        title = d.pop("title")

        def _parse_author(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        author = _parse_author(d.pop("author"))

        def _parse_channel_id(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        channel_id = _parse_channel_id(d.pop("channelId"))

        def _parse_length_seconds(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        length_seconds = _parse_length_seconds(d.pop("lengthSeconds"))

        def _parse_view_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        view_count = _parse_view_count(d.pop("viewCount"))

        is_live = d.pop("isLive")

        is_shorts_eligible = d.pop("isShortsEligible")

        keywords = cast(list[str], d.pop("keywords"))

        short_description = d.pop("shortDescription")

        def _parse_publish_date(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        publish_date = _parse_publish_date(d.pop("publishDate"))

        def _parse_upload_date(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        upload_date = _parse_upload_date(d.pop("uploadDate"))

        def _parse_category(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        category = _parse_category(d.pop("category"))

        def _parse_thumbnail_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        thumbnail_url = _parse_thumbnail_url(d.pop("thumbnailUrl"))

        caption_languages = cast(list[str], d.pop("captionLanguages"))

        playability_status = d.pop("playabilityStatus")

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        youtube_video_data = cls(
            video_id=video_id,
            title=title,
            author=author,
            channel_id=channel_id,
            length_seconds=length_seconds,
            view_count=view_count,
            is_live=is_live,
            is_shorts_eligible=is_shorts_eligible,
            keywords=keywords,
            short_description=short_description,
            publish_date=publish_date,
            upload_date=upload_date,
            category=category,
            thumbnail_url=thumbnail_url,
            caption_languages=caption_languages,
            playability_status=playability_status,
            web_url=web_url,
            app_url=app_url,
        )

        youtube_video_data.additional_properties = d
        return youtube_video_data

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
