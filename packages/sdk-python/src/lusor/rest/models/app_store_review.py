from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="AppStoreReview")


@_attrs_define
class AppStoreReview:
    """
    Attributes:
        id (str):
        author (str):
        rating (int):
        title (str):
        body (str):
        version (None | str):
        vote_sum (int | None):
        vote_count (int | None):
        updated_at (None | str):
    """

    id: str
    author: str
    rating: int
    title: str
    body: str
    version: None | str
    vote_sum: int | None
    vote_count: int | None
    updated_at: None | str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        id = self.id

        author = self.author

        rating = self.rating

        title = self.title

        body = self.body

        version: None | str
        version = self.version

        vote_sum: int | None
        vote_sum = self.vote_sum

        vote_count: int | None
        vote_count = self.vote_count

        updated_at: None | str
        updated_at = self.updated_at

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "id": id,
                "author": author,
                "rating": rating,
                "title": title,
                "body": body,
                "version": version,
                "voteSum": vote_sum,
                "voteCount": vote_count,
                "updatedAt": updated_at,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        id = d.pop("id")

        author = d.pop("author")

        rating = d.pop("rating")

        title = d.pop("title")

        body = d.pop("body")

        def _parse_version(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        version = _parse_version(d.pop("version"))

        def _parse_vote_sum(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        vote_sum = _parse_vote_sum(d.pop("voteSum"))

        def _parse_vote_count(data: object) -> int | None:
            if data is None:
                return data
            return cast(int | None, data)

        vote_count = _parse_vote_count(d.pop("voteCount"))

        def _parse_updated_at(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        updated_at = _parse_updated_at(d.pop("updatedAt"))

        app_store_review = cls(
            id=id,
            author=author,
            rating=rating,
            title=title,
            body=body,
            version=version,
            vote_sum=vote_sum,
            vote_count=vote_count,
            updated_at=updated_at,
        )

        app_store_review.additional_properties = d
        return app_store_review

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
