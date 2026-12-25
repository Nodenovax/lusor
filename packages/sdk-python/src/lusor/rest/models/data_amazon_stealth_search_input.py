from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.data_read_platform_preference import DataReadPlatformPreference
from ..types import UNSET, Unset

T = TypeVar("T", bound="DataAmazonStealthSearchInput")


@_attrs_define
class DataAmazonStealthSearchInput:
    """
    Attributes:
        query (str): Amazon product search query.
        country (str | Unset): Two-letter ISO country code (`us`, `uk`, `gb`, `ca`, `de`, `fr`, `es`, `it`, `jp`, `in`,
            `au`). Default: 'us'.
        page (int | Unset): 1-based results page. Default: 1.
        limit (int | Unset): Maximum number of matching products to return. Default: 20.
        platform (DataReadPlatformPreference | Unset): Preferred mobile browser platform for Tier 2 stealth reads.
            `auto` routes to an idle Cloud iPhone Safari session and overflows to Cloud Android when busy.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    query: str
    country: str | Unset = "us"
    page: int | Unset = 1
    limit: int | Unset = 20
    platform: DataReadPlatformPreference | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        query = self.query

        country = self.country

        page = self.page

        limit = self.limit

        platform: str | Unset = UNSET
        if not isinstance(self.platform, Unset):
            platform = self.platform.value

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "query": query,
            }
        )
        if country is not UNSET:
            field_dict["country"] = country
        if page is not UNSET:
            field_dict["page"] = page
        if limit is not UNSET:
            field_dict["limit"] = limit
        if platform is not UNSET:
            field_dict["platform"] = platform
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        query = d.pop("query")

        country = d.pop("country", UNSET)

        page = d.pop("page", UNSET)

        limit = d.pop("limit", UNSET)

        _platform = d.pop("platform", UNSET)
        platform: DataReadPlatformPreference | Unset
        if isinstance(_platform, Unset):
            platform = UNSET
        else:
            platform = DataReadPlatformPreference(_platform)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_amazon_stealth_search_input = cls(
            query=query,
            country=country,
            page=page,
            limit=limit,
            platform=platform,
            workspace_id=workspace_id,
        )

        data_amazon_stealth_search_input.additional_properties = d
        return data_amazon_stealth_search_input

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
