from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar

from attrs import define as _attrs_define

T = TypeVar("T", bound="PaygDeviceCreateRequestGps")


@_attrs_define
class PaygDeviceCreateRequestGps:
    """Optional US GPS coordinates (supported when `country` is `us`; omit for non-US regions to use regional defaults).

    Attributes:
        latitude (float):
        longitude (float):
    """

    latitude: float
    longitude: float

    def to_dict(self) -> dict[str, Any]:
        latitude = self.latitude

        longitude = self.longitude

        field_dict: dict[str, Any] = {}

        field_dict.update(
            {
                "latitude": latitude,
                "longitude": longitude,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        latitude = d.pop("latitude")

        longitude = d.pop("longitude")

        payg_device_create_request_gps = cls(
            latitude=latitude,
            longitude=longitude,
        )

        return payg_device_create_request_gps
