from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="AppStoreAppDetail")


@_attrs_define
class AppStoreAppDetail:
    """
    Attributes:
        app_id (str):
        track_id (int):
        bundle_id (str):
        name (str):
        developer (str):
        developer_id (int | None):
        category (None | str):
        rating (float | None):
        rating_count (int | None):
        price (float):
        formatted_price (str):
        currency (None | str):
        version (None | str):
        icon_url (None | str):
        release_date (None | str):
        current_version_release_date (None | str):
        content_rating (None | str):
        app_url (str):
        web_url (str):
        description (None | str):
        release_notes (None | str):
        genres (list[str]):
        screenshots (list[str]):
        file_size_bytes (int | None):
        minimum_os_version (None | str):
        seller_url (None | str):
        languages (list[str]):
    """

    app_id: str
    track_id: int
    bundle_id: str
    name: str
    developer: str
    developer_id: int | None
    category: None | str
    rating: float | None
    rating_count: int | None
    price: float
    formatted_price: str
    currency: None | str
    version: None | str
    icon_url: None | str
    release_date: None | str
    current_version_release_date: None | str
    content_rating: None | str
    app_url: str
    web_url: str
    description: None | str
    release_notes: None | str
    genres: list[str]
    screenshots: list[str]
    file_size_bytes: int | None
    minimum_os_version: None | str
    seller_url: None | str
    languages: list[str]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        app_id = self.app_id

        track_id = self.track_id

        bundle_id = self.bundle_id

        name = self.name

        developer = self.developer

        developer_id: int | None
        developer_id = self.developer_id

        category: None | str
        category = self.category

        rating: float | None
        rating = self.rating

        rating_count: int | None
        rating_count = self.rating_count

        price = self.price

        formatted_price = self.formatted_price

        currency: None | str
        currency = self.currency

        version: None | str
        version = self.version

        icon_url: None | str
        icon_url = self.icon_url

        release_date: None | str
        release_date = self.release_date

        current_version_release_date: None | str
        current_version_release_date = self.current_version_release_date

        content_rating: None | str
        content_rating = self.content_rating

        app_url = self.app_url

        web_url = self.web_url

        description: None | str
        description = self.description

        release_notes: None | str
        release_notes = self.release_notes

        genres = self.genres

        screenshots = self.screenshots

        file_size_bytes: int | None
        file_size_bytes = self.file_size_bytes

        minimum_os_version: None | str
        minimum_os_version = self.minimum_os_version

        seller_url: None | str
        seller_url = self.seller_url

        languages = self.languages

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "appId": app_id,
                "trackId": track_id,
                "bundleId": bundle_id,
                "name": name,
                "developer": developer,
                "developerId": developer_id,
                "category": category,
                "rating": rating,
                "ratingCount": rating_count,
                "price": price,
                "formattedPrice": formatted_price,
                "currency": currency,
                "version": version,
                "iconUrl": icon_url,
                "releaseDate": release_date,
                "currentVersionReleaseDate": current_version_release_date,
                "contentRating": content_rating,
                "appUrl": app_url,
                "webUrl": web_url,
                "description": description,
                "releaseNotes": release_notes,
                "genres": genres,
                "screenshots": screenshots,
                "fileSizeBytes": file_size_bytes,
                "minimumOsVersion": minimum_os_version,
                "sellerUrl": seller_url,
                "languages": languages,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        app_id = d.pop("appId")

        track_id = d.pop("trackId")

        bundle_id = d.pop("bundleId")

        name = d.pop("name")

        developer = d.pop("developer")

        def _parse_developer_id(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        developer_id = _parse_developer_id(d.pop("developerId"))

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

        def _parse_rating_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        rating_count = _parse_rating_count(d.pop("ratingCount"))

        price = d.pop("price")

        formatted_price = d.pop("formattedPrice")

        def _parse_currency(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        currency = _parse_currency(d.pop("currency"))

        def _parse_version(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        version = _parse_version(d.pop("version"))

        def _parse_icon_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        icon_url = _parse_icon_url(d.pop("iconUrl"))

        def _parse_release_date(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        release_date = _parse_release_date(d.pop("releaseDate"))

        def _parse_current_version_release_date(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        current_version_release_date = _parse_current_version_release_date(d.pop("currentVersionReleaseDate"))

        def _parse_content_rating(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        content_rating = _parse_content_rating(d.pop("contentRating"))

        app_url = d.pop("appUrl")

        web_url = d.pop("webUrl")

        def _parse_description(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        description = _parse_description(d.pop("description"))

        def _parse_release_notes(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        release_notes = _parse_release_notes(d.pop("releaseNotes"))

        genres = cast(list[str], d.pop("genres"))

        screenshots = cast(list[str], d.pop("screenshots"))

        def _parse_file_size_bytes(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        file_size_bytes = _parse_file_size_bytes(d.pop("fileSizeBytes"))

        def _parse_minimum_os_version(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        minimum_os_version = _parse_minimum_os_version(d.pop("minimumOsVersion"))

        def _parse_seller_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        seller_url = _parse_seller_url(d.pop("sellerUrl"))

        languages = cast(list[str], d.pop("languages"))

        app_store_app_detail = cls(
            app_id=app_id,
            track_id=track_id,
            bundle_id=bundle_id,
            name=name,
            developer=developer,
            developer_id=developer_id,
            category=category,
            rating=rating,
            rating_count=rating_count,
            price=price,
            formatted_price=formatted_price,
            currency=currency,
            version=version,
            icon_url=icon_url,
            release_date=release_date,
            current_version_release_date=current_version_release_date,
            content_rating=content_rating,
            app_url=app_url,
            web_url=web_url,
            description=description,
            release_notes=release_notes,
            genres=genres,
            screenshots=screenshots,
            file_size_bytes=file_size_bytes,
            minimum_os_version=minimum_os_version,
            seller_url=seller_url,
            languages=languages,
        )

        app_store_app_detail.additional_properties = d
        return app_store_app_detail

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
