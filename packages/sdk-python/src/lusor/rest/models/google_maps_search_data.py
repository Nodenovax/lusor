from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar

from attrs import define as _attrs_define
from attrs import field as _attrs_field

if TYPE_CHECKING:
    from ..models.google_maps_place import GoogleMapsPlace


T = TypeVar("T", bound="GoogleMapsSearchData")


@_attrs_define
class GoogleMapsSearchData:
    """
    Attributes:
        query (str):
        country (str):
        lang (str):
        count (int):
        places (list[GoogleMapsPlace]):
    """

    query: str
    country: str
    lang: str
    count: int
    places: list[GoogleMapsPlace]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        query = self.query

        country = self.country

        lang = self.lang

        count = self.count

        places = []
        for places_item_data in self.places:
            places_item = places_item_data.to_dict()
            places.append(places_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "query": query,
                "country": country,
                "lang": lang,
                "count": count,
                "places": places,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.google_maps_place import GoogleMapsPlace  # noqa: PLC0415

        d = dict(src_dict)
        query = d.pop("query")

        country = d.pop("country")

        lang = d.pop("lang")

        count = d.pop("count")

        places = []
        _places = d.pop("places")
        for places_item_data in _places:
            places_item = GoogleMapsPlace.from_dict(places_item_data)

            places.append(places_item)

        google_maps_search_data = cls(
            query=query,
            country=country,
            lang=lang,
            count=count,
            places=places,
        )

        google_maps_search_data.additional_properties = d
        return google_maps_search_data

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
