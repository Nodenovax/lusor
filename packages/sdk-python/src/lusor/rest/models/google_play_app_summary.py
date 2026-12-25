from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="GooglePlayAppSummary")


@_attrs_define
class GooglePlayAppSummary:
    """
    Attributes:
        package_id (str):
        name (str):
        developer (None | str):
        category (None | str):
        rating (float | None):
        price (float):
        formatted_price (str):
        currency (None | str):
        free (bool):
        icon_url (None | str):
        summary (None | str):
        app_url (str):
        web_url (str):
    """

    package_id: str
    name: str
    developer: None | str
    category: None | str
    rating: float | None
    price: float
    formatted_price: str
    currency: None | str
    free: bool
    icon_url: None | str
    summary: None | str
    app_url: str
    web_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        package_id = self.package_id

        name = self.name

        developer: None | str
        developer = self.developer

        category: None | str
        category = self.category

        rating: float | None
        rating = self.rating

        price = self.price

        formatted_price = self.formatted_price

        currency: None | str
        currency = self.currency

        free = self.free

        icon_url: None | str
        icon_url = self.icon_url

        summary: None | str
        summary = self.summary

        app_url = self.app_url

        web_url = self.web_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "packageId": package_id,
                "name": name,
                "developer": developer,
                "category": category,
                "rating": rating,
                "price": price,
                "formattedPrice": formatted_price,
                "currency": currency,
                "free": free,
                "iconUrl": icon_url,
                "summary": summary,
                "appUrl": app_url,
                "webUrl": web_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        package_id = d.pop("packageId")

        name = d.pop("name")

        def _parse_developer(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        developer = _parse_developer(d.pop("developer"))

        def _parse_category(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        category = _parse_category(d.pop("category"))

        def _parse_rating(data: object) -> float | None:
            if data is None:
                return data
            return cast(float | None, data)

        rating = _parse_rating(d.pop("rating"))

        price = d.pop("price")

        formatted_price = d.pop("formattedPrice")

        def _parse_currency(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        currency = _parse_currency(d.pop("currency"))

        free = d.pop("free")

        def _parse_icon_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        icon_url = _parse_icon_url(d.pop("iconUrl"))

        def _parse_summary(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        summary = _parse_summary(d.pop("summary"))

        app_url = d.pop("appUrl")

        web_url = d.pop("webUrl")

        google_play_app_summary = cls(
            package_id=package_id,
            name=name,
            developer=developer,
            category=category,
            rating=rating,
            price=price,
            formatted_price=formatted_price,
            currency=currency,
            free=free,
            icon_url=icon_url,
            summary=summary,
            app_url=app_url,
            web_url=web_url,
        )

        google_play_app_summary.additional_properties = d
        return google_play_app_summary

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
