from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.data_app_store_reviews_input_sort import DataAppStoreReviewsInputSort
from ..types import UNSET, Unset

T = TypeVar("T", bound="DataAppStoreReviewsInput")


@_attrs_define
class DataAppStoreReviewsInput:
    """Provide either `appId` or `bundleId`.

    Attributes:
        app_id (str | Unset): Numeric Apple App Store track ID.
        bundle_id (str | Unset): Apple bundle identifier.
        country (str | Unset): Two-letter ISO country code. Default: 'us'.
        sort (DataAppStoreReviewsInputSort | Unset): Review sort order. Default:
            DataAppStoreReviewsInputSort.MOSTRECENT.
        page (int | Unset): 1-based review feed page. Default: 1.
        rating (int | Unset): Optional star rating filter (1 to 5).
        limit (int | Unset): Maximum number of reviews to return. Default: 25.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    app_id: str | Unset = UNSET
    bundle_id: str | Unset = UNSET
    country: str | Unset = "us"
    sort: DataAppStoreReviewsInputSort | Unset = DataAppStoreReviewsInputSort.MOSTRECENT
    page: int | Unset = 1
    rating: int | Unset = UNSET
    limit: int | Unset = 25
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        app_id = self.app_id

        bundle_id = self.bundle_id

        country = self.country

        sort: str | Unset = UNSET
        if not isinstance(self.sort, Unset):
            sort = self.sort.value

        page = self.page

        rating = self.rating

        limit = self.limit

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update({})
        if app_id is not UNSET:
            field_dict["appId"] = app_id
        if bundle_id is not UNSET:
            field_dict["bundleId"] = bundle_id
        if country is not UNSET:
            field_dict["country"] = country
        if sort is not UNSET:
            field_dict["sort"] = sort
        if page is not UNSET:
            field_dict["page"] = page
        if rating is not UNSET:
            field_dict["rating"] = rating
        if limit is not UNSET:
            field_dict["limit"] = limit
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        app_id = d.pop("appId", UNSET)

        bundle_id = d.pop("bundleId", UNSET)

        country = d.pop("country", UNSET)

        _sort = d.pop("sort", UNSET)
        sort: DataAppStoreReviewsInputSort | Unset
        if isinstance(_sort, Unset):
            sort = UNSET
        else:
            sort = DataAppStoreReviewsInputSort(_sort)

        page = d.pop("page", UNSET)

        rating = d.pop("rating", UNSET)

        limit = d.pop("limit", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_app_store_reviews_input = cls(
            app_id=app_id,
            bundle_id=bundle_id,
            country=country,
            sort=sort,
            page=page,
            rating=rating,
            limit=limit,
            workspace_id=workspace_id,
        )

        data_app_store_reviews_input.additional_properties = d
        return data_app_store_reviews_input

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
