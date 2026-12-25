from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..types import UNSET, Unset

T = TypeVar("T", bound="DataPlayStoreSearchInput")


@_attrs_define
class DataPlayStoreSearchInput:
    """
    Attributes:
        query (str): Search keywords for Google Play Store.
        country (str | Unset): Two-letter ISO country code. Default: 'us'.
        lang (str | Unset): ISO language code (for example `"en"` or `"en-us"`). Default: 'en'.
        limit (int | Unset): Maximum number of matching apps to return. Default: 20.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    query: str
    country: str | Unset = "us"
    lang: str | Unset = "en"
    limit: int | Unset = 20
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        query = self.query

        country = self.country

        lang = self.lang

        limit = self.limit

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
        if lang is not UNSET:
            field_dict["lang"] = lang
        if limit is not UNSET:
            field_dict["limit"] = limit
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        query = d.pop("query")

        country = d.pop("country", UNSET)

        lang = d.pop("lang", UNSET)

        limit = d.pop("limit", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_play_store_search_input = cls(
            query=query,
            country=country,
            lang=lang,
            limit=limit,
            workspace_id=workspace_id,
        )

        data_play_store_search_input.additional_properties = d
        return data_play_store_search_input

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
