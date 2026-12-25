from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.app_store_reviews_data_sort import AppStoreReviewsDataSort

if TYPE_CHECKING:
    from ..models.app_store_review import AppStoreReview


T = TypeVar("T", bound="AppStoreReviewsData")


@_attrs_define
class AppStoreReviewsData:
    """
    Attributes:
        app_id (str):
        country (str):
        sort (AppStoreReviewsDataSort):
        page (int):
        count (int):
        reviews (list[AppStoreReview]):
    """

    app_id: str
    country: str
    sort: AppStoreReviewsDataSort
    page: int
    count: int
    reviews: list[AppStoreReview]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        app_id = self.app_id

        country = self.country

        sort = self.sort.value

        page = self.page

        count = self.count

        reviews = []
        for reviews_item_data in self.reviews:
            reviews_item = reviews_item_data.to_dict()
            reviews.append(reviews_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "appId": app_id,
                "country": country,
                "sort": sort,
                "page": page,
                "count": count,
                "reviews": reviews,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.app_store_review import AppStoreReview  # noqa: PLC0415

        d = dict(src_dict)
        app_id = d.pop("appId")

        country = d.pop("country")

        sort = AppStoreReviewsDataSort(d.pop("sort"))

        page = d.pop("page")

        count = d.pop("count")

        reviews = []
        _reviews = d.pop("reviews")
        for reviews_item_data in _reviews:
            reviews_item = AppStoreReview.from_dict(reviews_item_data)

            reviews.append(reviews_item)

        app_store_reviews_data = cls(
            app_id=app_id,
            country=country,
            sort=sort,
            page=page,
            count=count,
            reviews=reviews,
        )

        app_store_reviews_data.additional_properties = d
        return app_store_reviews_data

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
