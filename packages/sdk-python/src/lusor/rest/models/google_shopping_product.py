from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="GoogleShoppingProduct")


@_attrs_define
class GoogleShoppingProduct:
    """
    Attributes:
        title (str):
        price (float | None):
        price_text (None | str):
        currency (None | str):
        merchant (None | str):
        rating (float | None):
        review_count (int | None):
        image_url (None | str):
        web_url (str):
        app_url (str):
    """

    title: str
    price: float | None
    price_text: None | str
    currency: None | str
    merchant: None | str
    rating: float | None
    review_count: int | None
    image_url: None | str
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        title = self.title

        price: float | None
        price = self.price

        price_text: None | str
        price_text = self.price_text

        currency: None | str
        currency = self.currency

        merchant: None | str
        merchant = self.merchant

        rating: float | None
        rating = self.rating

        review_count: int | None
        review_count = self.review_count

        image_url: None | str
        image_url = self.image_url

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "title": title,
                "price": price,
                "priceText": price_text,
                "currency": currency,
                "merchant": merchant,
                "rating": rating,
                "reviewCount": review_count,
                "imageUrl": image_url,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        title = d.pop("title")

        def _parse_price(data: object) -> float | None:
            if data is None:
                return data
            return cast(float | None, data)

        price = _parse_price(d.pop("price"))

        def _parse_price_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        price_text = _parse_price_text(d.pop("priceText"))

        def _parse_currency(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        currency = _parse_currency(d.pop("currency"))

        def _parse_merchant(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        merchant = _parse_merchant(d.pop("merchant"))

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

        def _parse_image_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        image_url = _parse_image_url(d.pop("imageUrl"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        google_shopping_product = cls(
            title=title,
            price=price,
            price_text=price_text,
            currency=currency,
            merchant=merchant,
            rating=rating,
            review_count=review_count,
            image_url=image_url,
            web_url=web_url,
            app_url=app_url,
        )

        google_shopping_product.additional_properties = d
        return google_shopping_product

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
