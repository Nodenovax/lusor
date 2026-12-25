from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..types import UNSET, Unset

T = TypeVar("T", bound="DataPlayStoreAppInput")


@_attrs_define
class DataPlayStoreAppInput:
    """
    Attributes:
        package_id (str): Android package identifier (for example `"com.spotify.music"`).
        country (str | Unset): Two-letter ISO country code. Default: 'us'.
        lang (str | Unset): ISO language code. Default: 'en'.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    package_id: str
    country: str | Unset = "us"
    lang: str | Unset = "en"
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        package_id = self.package_id

        country = self.country

        lang = self.lang

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "packageId": package_id,
            }
        )
        if country is not UNSET:
            field_dict["country"] = country
        if lang is not UNSET:
            field_dict["lang"] = lang
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        package_id = d.pop("packageId")

        country = d.pop("country", UNSET)

        lang = d.pop("lang", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_play_store_app_input = cls(
            package_id=package_id,
            country=country,
            lang=lang,
            workspace_id=workspace_id,
        )

        data_play_store_app_input.additional_properties = d
        return data_play_store_app_input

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
