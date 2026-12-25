from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="YoutubeSearchItem")


@_attrs_define
class YoutubeSearchItem:
    """
    Attributes:
        video_id (str):
        title (str):
        channel_name (None | str):
        channel_id (None | str):
        channel_handle (None | str):
        views_text (None | str):
        duration (None | str):
        published_text (None | str):
        description_snippet (None | str):
        thumbnail_url (None | str):
        web_url (str):
        app_url (str):
    """

    video_id: str
    title: str
    channel_name: None | str
    channel_id: None | str
    channel_handle: None | str
    views_text: None | str
    duration: None | str
    published_text: None | str
    description_snippet: None | str
    thumbnail_url: None | str
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        video_id = self.video_id

        title = self.title

        channel_name: None | str
        channel_name = self.channel_name

        channel_id: None | str
        channel_id = self.channel_id

        channel_handle: None | str
        channel_handle = self.channel_handle

        views_text: None | str
        views_text = self.views_text

        duration: None | str
        duration = self.duration

        published_text: None | str
        published_text = self.published_text

        description_snippet: None | str
        description_snippet = self.description_snippet

        thumbnail_url: None | str
        thumbnail_url = self.thumbnail_url

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "videoId": video_id,
                "title": title,
                "channelName": channel_name,
                "channelId": channel_id,
                "channelHandle": channel_handle,
                "viewsText": views_text,
                "duration": duration,
                "publishedText": published_text,
                "descriptionSnippet": description_snippet,
                "thumbnailUrl": thumbnail_url,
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

        def _parse_channel_name(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        channel_name = _parse_channel_name(d.pop("channelName"))

        def _parse_channel_id(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        channel_id = _parse_channel_id(d.pop("channelId"))

        def _parse_channel_handle(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        channel_handle = _parse_channel_handle(d.pop("channelHandle"))

        def _parse_views_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        views_text = _parse_views_text(d.pop("viewsText"))

        def _parse_duration(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        duration = _parse_duration(d.pop("duration"))

        def _parse_published_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        published_text = _parse_published_text(d.pop("publishedText"))

        def _parse_description_snippet(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        description_snippet = _parse_description_snippet(d.pop("descriptionSnippet"))

        def _parse_thumbnail_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        thumbnail_url = _parse_thumbnail_url(d.pop("thumbnailUrl"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        youtube_search_item = cls(
            video_id=video_id,
            title=title,
            channel_name=channel_name,
            channel_id=channel_id,
            channel_handle=channel_handle,
            views_text=views_text,
            duration=duration,
            published_text=published_text,
            description_snippet=description_snippet,
            thumbnail_url=thumbnail_url,
            web_url=web_url,
            app_url=app_url,
        )

        youtube_search_item.additional_properties = d
        return youtube_search_item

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
