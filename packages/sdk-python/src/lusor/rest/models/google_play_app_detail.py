from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="GooglePlayAppDetail")


@_attrs_define
class GooglePlayAppDetail:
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
        developer_id (None | str):
        developer_email (None | str):
        developer_website (None | str):
        rating_text (None | str):
        ratings_count (int | None):
        reviews_count (int | None):
        installs (None | str):
        min_installs (int | None):
        contains_ads (bool):
        offers_iap (bool):
        iap_range (None | str):
        content_rating (None | str):
        header_image_url (None | str):
        screenshots (list[str]):
        description (None | str):
        recent_changes (None | str):
        version (None | str):
        updated_at (None | str):
        released_at (None | str):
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
    developer_id: None | str
    developer_email: None | str
    developer_website: None | str
    rating_text: None | str
    ratings_count: int | None
    reviews_count: int | None
    installs: None | str
    min_installs: int | None
    contains_ads: bool
    offers_iap: bool
    iap_range: None | str
    content_rating: None | str
    header_image_url: None | str
    screenshots: list[str]
    description: None | str
    recent_changes: None | str
    version: None | str
    updated_at: None | str
    released_at: None | str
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

        developer_id: None | str
        developer_id = self.developer_id

        developer_email: None | str
        developer_email = self.developer_email

        developer_website: None | str
        developer_website = self.developer_website

        rating_text: None | str
        rating_text = self.rating_text

        ratings_count: int | None
        ratings_count = self.ratings_count

        reviews_count: int | None
        reviews_count = self.reviews_count

        installs: None | str
        installs = self.installs

        min_installs: int | None
        min_installs = self.min_installs

        contains_ads = self.contains_ads

        offers_iap = self.offers_iap

        iap_range: None | str
        iap_range = self.iap_range

        content_rating: None | str
        content_rating = self.content_rating

        header_image_url: None | str
        header_image_url = self.header_image_url

        screenshots = self.screenshots

        description: None | str
        description = self.description

        recent_changes: None | str
        recent_changes = self.recent_changes

        version: None | str
        version = self.version

        updated_at: None | str
        updated_at = self.updated_at

        released_at: None | str
        released_at = self.released_at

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
                "developerId": developer_id,
                "developerEmail": developer_email,
                "developerWebsite": developer_website,
                "ratingText": rating_text,
                "ratingsCount": ratings_count,
                "reviewsCount": reviews_count,
                "installs": installs,
                "minInstalls": min_installs,
                "containsAds": contains_ads,
                "offersIap": offers_iap,
                "iapRange": iap_range,
                "contentRating": content_rating,
                "headerImageUrl": header_image_url,
                "screenshots": screenshots,
                "description": description,
                "recentChanges": recent_changes,
                "version": version,
                "updatedAt": updated_at,
                "releasedAt": released_at,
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

        def _parse_developer_id(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        developer_id = _parse_developer_id(d.pop("developerId"))

        def _parse_developer_email(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        developer_email = _parse_developer_email(d.pop("developerEmail"))

        def _parse_developer_website(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        developer_website = _parse_developer_website(d.pop("developerWebsite"))

        def _parse_rating_text(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        rating_text = _parse_rating_text(d.pop("ratingText"))

        def _parse_ratings_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        ratings_count = _parse_ratings_count(d.pop("ratingsCount"))

        def _parse_reviews_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        reviews_count = _parse_reviews_count(d.pop("reviewsCount"))

        def _parse_installs(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        installs = _parse_installs(d.pop("installs"))

        def _parse_min_installs(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        min_installs = _parse_min_installs(d.pop("minInstalls"))

        contains_ads = d.pop("containsAds")

        offers_iap = d.pop("offersIap")

        def _parse_iap_range(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        iap_range = _parse_iap_range(d.pop("iapRange"))

        def _parse_content_rating(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        content_rating = _parse_content_rating(d.pop("contentRating"))

        def _parse_header_image_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        header_image_url = _parse_header_image_url(d.pop("headerImageUrl"))

        screenshots = cast(list[str], d.pop("screenshots"))

        def _parse_description(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        description = _parse_description(d.pop("description"))

        def _parse_recent_changes(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        recent_changes = _parse_recent_changes(d.pop("recentChanges"))

        def _parse_version(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        version = _parse_version(d.pop("version"))

        def _parse_updated_at(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        updated_at = _parse_updated_at(d.pop("updatedAt"))

        def _parse_released_at(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        released_at = _parse_released_at(d.pop("releasedAt"))

        google_play_app_detail = cls(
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
            developer_id=developer_id,
            developer_email=developer_email,
            developer_website=developer_website,
            rating_text=rating_text,
            ratings_count=ratings_count,
            reviews_count=reviews_count,
            installs=installs,
            min_installs=min_installs,
            contains_ads=contains_ads,
            offers_iap=offers_iap,
            iap_range=iap_range,
            content_rating=content_rating,
            header_image_url=header_image_url,
            screenshots=screenshots,
            description=description,
            recent_changes=recent_changes,
            version=version,
            updated_at=updated_at,
            released_at=released_at,
        )

        google_play_app_detail.additional_properties = d
        return google_play_app_detail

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
