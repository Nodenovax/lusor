from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="AmazonProductData")


@_attrs_define
class AmazonProductData:
    """
    Attributes:
        asin (str):
        country (str):
        title (str):
        brand (None | str):
        price (float | None):
        price_text (None | str):
        currency (str):
        rating (float | None):
        review_count (int | None):
        availability (None | str):
        features (list[str]):
        image_url (None | str):
        breadcrumbs (list[str]):
        web_url (str):
        app_url (str):
    """

    asin: str
    country: str
    title: str
    brand: None | str
    price: float | None
    price_text: None | str
    currency: str
    rating: float | None
    review_count: int | None
    availability: None | str
    features: list[str]
    image_url: None | str
    breadcrumbs: list[str]
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        asin = self.asin

        country = self.country

        title = self.title

        brand: None | str
        brand = self.brand

        price: float | None
        price = self.price

        price_text: None | str
        price_text = self.price_text

        currency = self.currency

        rating: float | None
        rating = self.rating

        review_count: int | None
        review_count = self.review_count

        availability: None | str
        availability = self.availability

        features = self.features

        image_url: None | str
        image_url = self.image_url

        breadcrumbs = self.breadcrumbs

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "asin": asin,
                "country": country,
                "title": title,
                "brand": brand,
                "price": price,
                "priceText": price_text,
                "currency": currency,
                "rating": rating,
                "reviewCount": review_count,
                "availability": availability,
                "features": features,
                "imageUrl": image_url,
                "breadcrumbs": breadcrumbs,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        asin = d.pop("asin")

        country = d.pop("country")

        title = d.pop("title")

        def _parse_brand(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        brand = _parse_brand(d.pop("brand"))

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

        currency = d.pop("currency")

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

        def _parse_availability(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        availability = _parse_availability(d.pop("availability"))

        features = cast(list[str], d.pop("features"))

        def _parse_image_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        image_url = _parse_image_url(d.pop("imageUrl"))

        breadcrumbs = cast(list[str], d.pop("breadcrumbs"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        amazon_product_data = cls(
            asin=asin,
            country=country,
            title=title,
            brand=brand,
            price=price,
            price_text=price_text,
            currency=currency,
            rating=rating,
            review_count=review_count,
            availability=availability,
            features=features,
            image_url=image_url,
            breadcrumbs=breadcrumbs,
            web_url=web_url,
            app_url=app_url,
        )

        amazon_product_data.additional_properties = d
        return amazon_product_data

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
