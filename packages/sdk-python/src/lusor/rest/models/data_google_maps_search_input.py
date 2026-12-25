from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..types import UNSET, Unset

T = TypeVar("T", bound="DataGoogleMapsSearchInput")


@_attrs_define
class DataGoogleMapsSearchInput:
    """Provide `lat` and `lng` together, or omit both.

    Attributes:
        query (str): Place or business search query.
        location (str | Unset): Optional city, neighborhood, or postal code appended to the search.
        lat (float | Unset): Optional viewport latitude (must be sent with `lng`).
        lng (float | Unset): Optional viewport longitude (must be sent with `lat`).
        zoom_meters (int | Unset): Optional viewport altitude in meters when `lat` and `lng` are provided.
        country (str | Unset): Two-letter ISO country code. Default: 'us'.
        lang (str | Unset): ISO language code. Default: 'en'.
        limit (int | Unset): Maximum number of places to return. Default: 10.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    query: str
    location: str | Unset = UNSET
    lat: float | Unset = UNSET
    lng: float | Unset = UNSET
    zoom_meters: int | Unset = UNSET
    country: str | Unset = "us"
    lang: str | Unset = "en"
    limit: int | Unset = 10
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        query = self.query

        location = self.location

        lat = self.lat

        lng = self.lng

        zoom_meters = self.zoom_meters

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
        if location is not UNSET:
            field_dict["location"] = location
        if lat is not UNSET:
            field_dict["lat"] = lat
        if lng is not UNSET:
            field_dict["lng"] = lng
        if zoom_meters is not UNSET:
            field_dict["zoomMeters"] = zoom_meters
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

        location = d.pop("location", UNSET)

        lat = d.pop("lat", UNSET)

        lng = d.pop("lng", UNSET)

        zoom_meters = d.pop("zoomMeters", UNSET)

        country = d.pop("country", UNSET)

        lang = d.pop("lang", UNSET)

        limit = d.pop("limit", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_google_maps_search_input = cls(
            query=query,
            location=location,
            lat=lat,
            lng=lng,
            zoom_meters=zoom_meters,
            country=country,
            lang=lang,
            limit=limit,
            workspace_id=workspace_id,
        )

        data_google_maps_search_input.additional_properties = d
        return data_google_maps_search_input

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
