from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="YoutubeChannelData")


@_attrs_define
class YoutubeChannelData:
    """
    Attributes:
        channel_id (None | str):
        handle (None | str):
        title (str):
        description (None | str):
        subscriber_text (None | str):
        video_count_text (None | str):
        avatar_url (None | str):
        banner_url (None | str):
        keywords (list[str]):
        is_family_safe (bool | None):
        rss_url (None | str):
        web_url (str):
        app_url (str):
    """

    channel_id: None | str
    handle: None | str
    title: str
    description: None | str
    subscriber_text: None | str
    video_count_text: None | str
    avatar_url: None | str
    banner_url: None | str
    keywords: list[str]
    is_family_safe: bool | None
    rss_url: None | str
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        channel_id: None | str
        channel_id = self.channel_id

        handle: None | str
        handle = self.handle

        title = self.title

        description: None | str
        description = self.description

        subscriber_text: None | str
        subscriber_text = self.subscriber_text

        video_count_text: None | str
        video_count_text = self.video_count_text

        avatar_url: None | str
        avatar_url = self.avatar_url

        banner_url: None | str
        banner_url = self.banner_url

        keywords = self.keywords

        is_family_safe: bool | None
        is_family_safe = self.is_family_safe

        rss_url: None | str
        rss_url = self.rss_url

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "channelId": channel_id,
                "handle": handle,
                "title": title,
                "description": description,
                "subscriberText": subscriber_text,
                "videoCountText": video_count_text,
                "avatarUrl": avatar_url,
                "bannerUrl": banner_url,
                "keywords": keywords,
                "isFamilySafe": is_family_safe,
                "rssUrl": rss_url,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)

        def _parse_channel_id(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        channel_id = _parse_channel_id(d.pop("channelId"))

        def _parse_handle(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        handle = _parse_handle(d.pop("handle"))

        title = d.pop("title")

        def _parse_description(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        description = _parse_description(d.pop("description"))

        def _parse_subscriber_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        subscriber_text = _parse_subscriber_text(d.pop("subscriberText"))

        def _parse_video_count_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        video_count_text = _parse_video_count_text(d.pop("videoCountText"))

        def _parse_avatar_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        avatar_url = _parse_avatar_url(d.pop("avatarUrl"))

        def _parse_banner_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        banner_url = _parse_banner_url(d.pop("bannerUrl"))

        keywords = cast(list[str], d.pop("keywords"))

        def _parse_is_family_safe(data: object) -> bool | None:
            if data is None:
                return data
            return cast(bool | None, data)

        is_family_safe = _parse_is_family_safe(d.pop("isFamilySafe"))

        def _parse_rss_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        rss_url = _parse_rss_url(d.pop("rssUrl"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        youtube_channel_data = cls(
            channel_id=channel_id,
            handle=handle,
            title=title,
            description=description,
            subscriber_text=subscriber_text,
            video_count_text=video_count_text,
            avatar_url=avatar_url,
            banner_url=banner_url,
            keywords=keywords,
            is_family_safe=is_family_safe,
            rss_url=rss_url,
            web_url=web_url,
            app_url=app_url,
        )

        youtube_channel_data.additional_properties = d
        return youtube_channel_data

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
