from __future__ import annotations

import datetime
from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.device_prepaid_billing_period import DevicePrepaidBillingPeriod
from ..models.device_prepaid_billing_status import DevicePrepaidBillingStatus

T = TypeVar("T", bound="DevicePrepaidBilling")


@_attrs_define
class DevicePrepaidBilling:
    """
    Attributes:
        status (DevicePrepaidBillingStatus): Current fixed-term prepaid billing state of the phone.
        period (DevicePrepaidBillingPeriod): Prepaid billing term length.
        current_period_end (datetime.datetime): When the current prepaid term ends.
        paused_at (datetime.datetime | None): When the phone entered paused grace after term expiry; null while active
            or before grace.
        grace_ends_at (datetime.datetime | None): Deadline at the end of the 7-day paused grace window before the phone
            is released; null when not in grace.
        can_renew (bool): Whether the phone can currently be renewed for another prepaid term.
    """

    status: DevicePrepaidBillingStatus
    period: DevicePrepaidBillingPeriod
    current_period_end: datetime.datetime
    paused_at: datetime.datetime | None
    grace_ends_at: datetime.datetime | None
    can_renew: bool
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        status = self.status.value

        period = self.period.value

        current_period_end = self.current_period_end.isoformat()

        paused_at: None | str
        if isinstance(self.paused_at, datetime.datetime):
            paused_at = self.paused_at.isoformat()
        else:
            paused_at = self.paused_at

        grace_ends_at: None | str
        if isinstance(self.grace_ends_at, datetime.datetime):
            grace_ends_at = self.grace_ends_at.isoformat()
        else:
            grace_ends_at = self.grace_ends_at

        can_renew = self.can_renew

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "status": status,
                "period": period,
                "currentPeriodEnd": current_period_end,
                "pausedAt": paused_at,
                "graceEndsAt": grace_ends_at,
                "canRenew": can_renew,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        status = DevicePrepaidBillingStatus(d.pop("status"))

        period = DevicePrepaidBillingPeriod(d.pop("period"))

        current_period_end = datetime.datetime.fromisoformat(d.pop("currentPeriodEnd"))

        def _parse_paused_at(data: object) -> datetime.datetime | None:
            if data is None:
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                paused_at_type_0 = datetime.datetime.fromisoformat(data)

                return paused_at_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None, data)

        paused_at = _parse_paused_at(d.pop("pausedAt"))

        def _parse_grace_ends_at(data: object) -> datetime.datetime | None:
            if data is None:
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                grace_ends_at_type_0 = datetime.datetime.fromisoformat(data)

                return grace_ends_at_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None, data)

        grace_ends_at = _parse_grace_ends_at(d.pop("graceEndsAt"))

        can_renew = d.pop("canRenew")

        device_prepaid_billing = cls(
            status=status,
            period=period,
            current_period_end=current_period_end,
            paused_at=paused_at,
            grace_ends_at=grace_ends_at,
            can_renew=can_renew,
        )

        device_prepaid_billing.additional_properties = d
        return device_prepaid_billing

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
