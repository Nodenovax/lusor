from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar

from attrs import define as _attrs_define
from attrs import field as _attrs_field

if TYPE_CHECKING:
    from ..models.youtube_search_item import YoutubeSearchItem


T = TypeVar("T", bound="YoutubeSearchData")


@_attrs_define
class YoutubeSearchData:
    """
    Attributes:
        query (str):
        country (str):
        lang (str):
        count (int):
        videos (list[YoutubeSearchItem]):
    """

    query: str
    country: str
    lang: str
    count: int
    videos: list[YoutubeSearchItem]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        query = self.query

        country = self.country

        lang = self.lang

        count = self.count

        videos = []
        for videos_item_data in self.videos:
            videos_item = videos_item_data.to_dict()
            videos.append(videos_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "query": query,
                "country": country,
                "lang": lang,
                "count": count,
                "videos": videos,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.youtube_search_item import YoutubeSearchItem  # noqa: PLC0415

        d = dict(src_dict)
        query = d.pop("query")

        country = d.pop("country")

        lang = d.pop("lang")

        count = d.pop("count")

        videos = []
        _videos = d.pop("videos")
        for videos_item_data in _videos:
            videos_item = YoutubeSearchItem.from_dict(videos_item_data)

            videos.append(videos_item)

        youtube_search_data = cls(
            query=query,
            country=country,
            lang=lang,
            count=count,
            videos=videos,
        )

        youtube_search_data.additional_properties = d
        return youtube_search_data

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
