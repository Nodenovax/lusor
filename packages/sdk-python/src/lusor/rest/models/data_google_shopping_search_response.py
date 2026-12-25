from __future__ import annotations

import datetime
from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.data_read_browser_platform import DataReadBrowserPlatform
from ..models.data_read_source import DataReadSource
from ..models.data_read_tier import DataReadTier
from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.google_shopping_search_data import GoogleShoppingSearchData


T = TypeVar("T", bound="DataGoogleShoppingSearchResponse")


@_attrs_define
class DataGoogleShoppingSearchResponse:
    """
    Attributes:
        data (GoogleShoppingSearchData):
        cached (bool):
        tier (DataReadTier):
        source (DataReadSource):
        fetched_at (datetime.datetime):
        credits_used (int):
        platform (DataReadBrowserPlatform | Unset): Mobile browser platform that served a Tier 2 stealth read.
        warnings (list[str] | Unset):
    """

    data: GoogleShoppingSearchData
    cached: bool
    tier: DataReadTier
    source: DataReadSource
    fetched_at: datetime.datetime
    credits_used: int
    platform: DataReadBrowserPlatform | Unset = UNSET
    warnings: list[str] | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        data = self.data.to_dict()

        cached = self.cached

        tier = self.tier.value

        source = self.source.value

        fetched_at = self.fetched_at.isoformat()

        credits_used = self.credits_used

        platform: str | Unset = UNSET
        if not isinstance(self.platform, Unset):
            platform = self.platform.value

        warnings: list[str] | Unset = UNSET
        if not isinstance(self.warnings, Unset):
            warnings = self.warnings

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "data": data,
                "cached": cached,
                "tier": tier,
                "source": source,
                "fetchedAt": fetched_at,
                "creditsUsed": credits_used,
            }
        )
        if platform is not UNSET:
            field_dict["platform"] = platform
        if warnings is not UNSET:
            field_dict["warnings"] = warnings

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.google_shopping_search_data import GoogleShoppingSearchData  # noqa: PLC0415

        d = dict(src_dict)
        data = GoogleShoppingSearchData.from_dict(d.pop("data"))

        cached = d.pop("cached")

        tier = DataReadTier(d.pop("tier"))

        source = DataReadSource(d.pop("source"))

        fetched_at = datetime.datetime.fromisoformat(d.pop("fetchedAt"))

        credits_used = d.pop("creditsUsed")

        _platform = d.pop("platform", UNSET)
        platform: DataReadBrowserPlatform | Unset
        if isinstance(_platform, Unset):
            platform = UNSET
        else:
            platform = DataReadBrowserPlatform(_platform)

        warnings = cast(list[str], d.pop("warnings", UNSET))

        data_google_shopping_search_response = cls(
            data=data,
            cached=cached,
            tier=tier,
            source=source,
            fetched_at=fetched_at,
            credits_used=credits_used,
            platform=platform,
            warnings=warnings,
        )

        data_google_shopping_search_response.additional_properties = d
        return data_google_shopping_search_response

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
