from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.data_read_platform_preference import DataReadPlatformPreference
from ..types import UNSET, Unset

T = TypeVar("T", bound="DataAmazonStealthProductInput")


@_attrs_define
class DataAmazonStealthProductInput:
    """
    Attributes:
        asin (str): Amazon 10-character ASIN or product URL.
        country (str | Unset): Two-letter ISO country code (`us`, `uk`, `gb`, `ca`, `de`, `fr`, `es`, `it`, `jp`, `in`,
            `au`). Default: 'us'.
        platform (DataReadPlatformPreference | Unset): Preferred mobile browser platform for Tier 2 stealth reads.
            `auto` routes to an idle Cloud iPhone Safari session and overflows to Cloud Android when busy.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    asin: str
    country: str | Unset = "us"
    platform: DataReadPlatformPreference | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        asin = self.asin

        country = self.country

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
                "asin": asin,
            }
        )
        if country is not UNSET:
            field_dict["country"] = country
        if platform is not UNSET:
            field_dict["platform"] = platform
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        asin = d.pop("asin")

        country = d.pop("country", UNSET)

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

        data_amazon_stealth_product_input = cls(
            asin=asin,
            country=country,
            platform=platform,
            workspace_id=workspace_id,
        )

        data_amazon_stealth_product_input.additional_properties = d
        return data_amazon_stealth_product_input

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
