from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar

from attrs import define as _attrs_define

from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.payg_device_create_request_gps import PaygDeviceCreateRequestGps


T = TypeVar("T", bound="PaygDeviceCreateRequest")


@_attrs_define
class PaygDeviceCreateRequest:
    """
    Attributes:
        name (str | Unset): Optional display name for the phone.
        gps (PaygDeviceCreateRequestGps | Unset): Optional US GPS coordinates (supported when `country` is `us`; omit
            for non-US regions to use regional defaults).
        timezone (str | Unset): Optional US IANA timezone (for example, `America/New_York`; supported when `country` is
            `us`; omit for non-US regions to use regional defaults).
        country (str | Unset): Optional ISO 3166-1 alpha-2 Cloud Android region (case-insensitive,
            default `us`). Must be one of `cloudAndroidRegions` from
            `GET /v1/workspaces/{workspaceId}/internet/locations`.
             Default: 'us'.
    """

    name: str | Unset = UNSET
    gps: PaygDeviceCreateRequestGps | Unset = UNSET
    timezone: str | Unset = UNSET
    country: str | Unset = "us"

    def to_dict(self) -> dict[str, Any]:
        name = self.name

        gps: dict[str, Any] | Unset = UNSET
        if not isinstance(self.gps, Unset):
            gps = self.gps.to_dict()

        timezone = self.timezone

        country = self.country

        field_dict: dict[str, Any] = {}

        field_dict.update({})
        if name is not UNSET:
            field_dict["name"] = name
        if gps is not UNSET:
            field_dict["gps"] = gps
        if timezone is not UNSET:
            field_dict["timezone"] = timezone
        if country is not UNSET:
            field_dict["country"] = country

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.payg_device_create_request_gps import PaygDeviceCreateRequestGps  # noqa: PLC0415

        d = dict(src_dict)
        name = d.pop("name", UNSET)

        _gps = d.pop("gps", UNSET)
        gps: PaygDeviceCreateRequestGps | Unset
        if isinstance(_gps, Unset):
            gps = UNSET
        else:
            gps = PaygDeviceCreateRequestGps.from_dict(_gps)

        timezone = d.pop("timezone", UNSET)

        country = d.pop("country", UNSET)

        payg_device_create_request = cls(
            name=name,
            gps=gps,
            timezone=timezone,
            country=country,
        )

        return payg_device_create_request
