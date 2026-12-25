from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="GoogleMapsPlace")


@_attrs_define
class GoogleMapsPlace:
    """
    Attributes:
        name (str):
        rating (float | None):
        review_count (int | None):
        address (None | str):
        category (None | str):
        categories (list[str]):
        lat (float | None):
        lng (float | None):
        phone (None | str):
        website (None | str):
        place_id (None | str):
        cid (None | str):
        price_level (None | str):
        maps_url (str):
        web_url (str):
        app_url (str):
    """

    name: str
    rating: float | None
    review_count: int | None
    address: None | str
    category: None | str
    categories: list[str]
    lat: float | None
    lng: float | None
    phone: None | str
    website: None | str
    place_id: None | str
    cid: None | str
    price_level: None | str
    maps_url: str
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        name = self.name

        rating: float | None
        rating = self.rating

        review_count: int | None
        review_count = self.review_count

        address: None | str
        address = self.address

        category: None | str
        category = self.category

        categories = self.categories

        lat: float | None
        lat = self.lat

        lng: float | None
        lng = self.lng

        phone: None | str
        phone = self.phone

        website: None | str
        website = self.website

        place_id: None | str
        place_id = self.place_id

        cid: None | str
        cid = self.cid

        price_level: None | str
        price_level = self.price_level

        maps_url = self.maps_url

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "name": name,
                "rating": rating,
                "reviewCount": review_count,
                "address": address,
                "category": category,
                "categories": categories,
                "lat": lat,
                "lng": lng,
                "phone": phone,
                "website": website,
                "placeId": place_id,
                "cid": cid,
                "priceLevel": price_level,
                "mapsUrl": maps_url,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        name = d.pop("name")

        def _parse_rating(data: object) -> float | None:
            if data is None:
                return data
            return cast(float | None, data)

        rating = _parse_rating(d.pop("rating"))

        def _parse_review_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        review_count = _parse_review_count(d.pop("reviewCount"))

        def _parse_address(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        address = _parse_address(d.pop("address"))

        def _parse_category(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        category = _parse_category(d.pop("category"))

        categories = cast(list[str], d.pop("categories"))

        def _parse_lat(data: object) -> float | None:
            if data is None:
                return data
            return cast(float | None, data)

        lat = _parse_lat(d.pop("lat"))

        def _parse_lng(data: object) -> float | None:
            if data is None:
                return data
            return cast(float | None, data)

        lng = _parse_lng(d.pop("lng"))

        def _parse_phone(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        phone = _parse_phone(d.pop("phone"))

        def _parse_website(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        website = _parse_website(d.pop("website"))

        def _parse_place_id(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        place_id = _parse_place_id(d.pop("placeId"))

        def _parse_cid(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        cid = _parse_cid(d.pop("cid"))

        def _parse_price_level(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        price_level = _parse_price_level(d.pop("priceLevel"))

        maps_url = d.pop("mapsUrl")

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        google_maps_place = cls(
            name=name,
            rating=rating,
            review_count=review_count,
            address=address,
            category=category,
            categories=categories,
            lat=lat,
            lng=lng,
            phone=phone,
            website=website,
            place_id=place_id,
            cid=cid,
            price_level=price_level,
            maps_url=maps_url,
            web_url=web_url,
            app_url=app_url,
        )

        google_maps_place.additional_properties = d
        return google_maps_place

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
