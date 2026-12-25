from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.data_app_store_charts_input_chart import DataAppStoreChartsInputChart
from ..types import UNSET, Unset

T = TypeVar("T", bound="DataAppStoreChartsInput")


@_attrs_define
class DataAppStoreChartsInput:
    """
    Attributes:
        chart (DataAppStoreChartsInputChart | Unset): App Store chart list to read. Default:
            DataAppStoreChartsInputChart.TOP_FREE.
        country (str | Unset): Two-letter ISO country code. Default: 'us'.
        limit (int | Unset): Maximum number of chart entries to return. Default: 25.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    chart: DataAppStoreChartsInputChart | Unset = DataAppStoreChartsInputChart.TOP_FREE
    country: str | Unset = "us"
    limit: int | Unset = 25
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        chart: str | Unset = UNSET
        if not isinstance(self.chart, Unset):
            chart = self.chart.value

        country = self.country

        limit = self.limit

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update({})
        if chart is not UNSET:
            field_dict["chart"] = chart
        if country is not UNSET:
            field_dict["country"] = country
        if limit is not UNSET:
            field_dict["limit"] = limit
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        _chart = d.pop("chart", UNSET)
        chart: DataAppStoreChartsInputChart | Unset
        if isinstance(_chart, Unset):
            chart = UNSET
        else:
            chart = DataAppStoreChartsInputChart(_chart)

        country = d.pop("country", UNSET)

        limit = d.pop("limit", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_app_store_charts_input = cls(
            chart=chart,
            country=country,
            limit=limit,
            workspace_id=workspace_id,
        )

        data_app_store_charts_input.additional_properties = d
        return data_app_store_charts_input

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
