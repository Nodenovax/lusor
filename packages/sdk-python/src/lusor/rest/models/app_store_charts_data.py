from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.app_store_charts_data_chart import AppStoreChartsDataChart

if TYPE_CHECKING:
    from ..models.app_store_chart_entry import AppStoreChartEntry


T = TypeVar("T", bound="AppStoreChartsData")


@_attrs_define
class AppStoreChartsData:
    """
    Attributes:
        country (str):
        chart (AppStoreChartsDataChart):
        updated_at (None | str):
        count (int):
        apps (list[AppStoreChartEntry]):
    """

    country: str
    chart: AppStoreChartsDataChart
    updated_at: None | str
    count: int
    apps: list[AppStoreChartEntry]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        country = self.country

        chart = self.chart.value

        updated_at: None | str
        updated_at = self.updated_at

        count = self.count

        apps = []
        for apps_item_data in self.apps:
            apps_item = apps_item_data.to_dict()
            apps.append(apps_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "country": country,
                "chart": chart,
                "updatedAt": updated_at,
                "count": count,
                "apps": apps,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.app_store_chart_entry import AppStoreChartEntry  # noqa: PLC0415

        d = dict(src_dict)
        country = d.pop("country")

        chart = AppStoreChartsDataChart(d.pop("chart"))

        def _parse_updated_at(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        updated_at = _parse_updated_at(d.pop("updatedAt"))

        count = d.pop("count")

        apps = []
        _apps = d.pop("apps")
        for apps_item_data in _apps:
            apps_item = AppStoreChartEntry.from_dict(apps_item_data)

            apps.append(apps_item)

        app_store_charts_data = cls(
            country=country,
            chart=chart,
            updated_at=updated_at,
            count=count,
            apps=apps,
        )

        app_store_charts_data.additional_properties = d
        return app_store_charts_data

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
