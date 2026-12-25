from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="AppStoreChartEntry")


@_attrs_define
class AppStoreChartEntry:
    """
    Attributes:
        rank (int):
        app_id (str):
        name (str):
        developer (str):
        icon_url (None | str):
        genres (list[str]):
        release_date (None | str):
        web_url (str):
    """

    rank: int
    app_id: str
    name: str
    developer: str
    icon_url: None | str
    genres: list[str]
    release_date: None | str
    web_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        rank = self.rank

        app_id = self.app_id

        name = self.name

        developer = self.developer

        icon_url: None | str
        icon_url = self.icon_url

        genres = self.genres

        release_date: None | str
        release_date = self.release_date

        web_url = self.web_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "rank": rank,
                "appId": app_id,
                "name": name,
                "developer": developer,
                "iconUrl": icon_url,
                "genres": genres,
                "releaseDate": release_date,
                "webUrl": web_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        rank = d.pop("rank")

        app_id = d.pop("appId")

        name = d.pop("name")

        developer = d.pop("developer")

        def _parse_icon_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        icon_url = _parse_icon_url(d.pop("iconUrl"))

        genres = cast(list[str], d.pop("genres"))

        def _parse_release_date(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        release_date = _parse_release_date(d.pop("releaseDate"))

        web_url = d.pop("webUrl")

        app_store_chart_entry = cls(
            rank=rank,
            app_id=app_id,
            name=name,
            developer=developer,
            icon_url=icon_url,
            genres=genres,
            release_date=release_date,
            web_url=web_url,
        )

        app_store_chart_entry.additional_properties = d
        return app_store_chart_entry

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
