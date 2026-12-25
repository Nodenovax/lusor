from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.google_play_reviews_data_sort import GooglePlayReviewsDataSort

if TYPE_CHECKING:
    from ..models.google_play_review import GooglePlayReview


T = TypeVar("T", bound="GooglePlayReviewsData")


@_attrs_define
class GooglePlayReviewsData:
    """
    Attributes:
        package_id (str):
        country (str):
        lang (str):
        sort (GooglePlayReviewsDataSort):
        count (int):
        next_cursor (None | str):
        reviews (list[GooglePlayReview]):
    """

    package_id: str
    country: str
    lang: str
    sort: GooglePlayReviewsDataSort
    count: int
    next_cursor: None | str
    reviews: list[GooglePlayReview]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        package_id = self.package_id

        country = self.country

        lang = self.lang

        sort = self.sort.value

        count = self.count

        next_cursor: None | str
        next_cursor = self.next_cursor

        reviews = []
        for reviews_item_data in self.reviews:
            reviews_item = reviews_item_data.to_dict()
            reviews.append(reviews_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "packageId": package_id,
                "country": country,
                "lang": lang,
                "sort": sort,
                "count": count,
                "nextCursor": next_cursor,
                "reviews": reviews,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.google_play_review import GooglePlayReview  # noqa: PLC0415

        d = dict(src_dict)
        package_id = d.pop("packageId")

        country = d.pop("country")

        lang = d.pop("lang")

        sort = GooglePlayReviewsDataSort(d.pop("sort"))

        count = d.pop("count")

        def _parse_next_cursor(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        next_cursor = _parse_next_cursor(d.pop("nextCursor"))

        reviews = []
        _reviews = d.pop("reviews")
        for reviews_item_data in _reviews:
            reviews_item = GooglePlayReview.from_dict(reviews_item_data)

            reviews.append(reviews_item)

        google_play_reviews_data = cls(
            package_id=package_id,
            country=country,
            lang=lang,
            sort=sort,
            count=count,
            next_cursor=next_cursor,
            reviews=reviews,
        )

        google_play_reviews_data.additional_properties = d
        return google_play_reviews_data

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
