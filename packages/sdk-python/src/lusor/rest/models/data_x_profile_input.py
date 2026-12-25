from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.data_read_platform_preference import DataReadPlatformPreference
from ..types import UNSET, Unset

T = TypeVar("T", bound="DataXProfileInput")


@_attrs_define
class DataXProfileInput:
    """
    Attributes:
        handle (str): Public X handle (with or without leading `@`) or `https://x.com/<handle>` profile URL.
        limit (int | Unset): Maximum number of recent posts to return. Default: 10.
        platform (DataReadPlatformPreference | Unset): Preferred mobile browser platform for Tier 2 stealth reads.
            `auto` routes to an idle Cloud iPhone Safari session and overflows to Cloud Android when busy.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    handle: str
    limit: int | Unset = 10
    platform: DataReadPlatformPreference | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        handle = self.handle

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
                "handle": handle,
            }
        )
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
        handle = d.pop("handle")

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

        data_x_profile_input = cls(
            handle=handle,
            limit=limit,
            platform=platform,
            workspace_id=workspace_id,
        )

        data_x_profile_input.additional_properties = d
        return data_x_profile_input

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
