from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.busy_error import BusyError
from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.busy_details import BusyDetails


T = TypeVar("T", bound="Busy")


@_attrs_define
class Busy:
    """A `429` refusal. `device_busy` carries `currentSessionId` (the run
    holding the phone); `cap_busy` does not. A Persistent IP
    replacement can also answer `replace_limit` (3 in 24 hours) or
    `refund_pending`, and a new IP `rotate_cooldown` (60 seconds
    between changes). Any authenticated request
    can also get `rate_limit_exceeded` when the API's request rate limit
    is exceeded; it comes with a `Retry-After` header in seconds. A
    `/v1/data/*` lookup can also answer `rate_limited` when the target
    data source temporarily rate-limits the request (no credits charged).

        Attributes:
            error (BusyError):
            current_session_id (None | str | Unset):
            message (str | Unset):
            details (BusyDetails | Unset):
    """

    error: BusyError
    current_session_id: None | str | Unset = UNSET
    message: str | Unset = UNSET
    details: BusyDetails | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        error = self.error.value

        current_session_id: None | str | Unset
        if isinstance(self.current_session_id, Unset):
            current_session_id = UNSET
        else:
            current_session_id = self.current_session_id

        message = self.message

        details: dict[str, Any] | Unset = UNSET
        if not isinstance(self.details, Unset):
            details = self.details.to_dict()

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "error": error,
            }
        )
        if current_session_id is not UNSET:
            field_dict["currentSessionId"] = current_session_id
        if message is not UNSET:
            field_dict["message"] = message
        if details is not UNSET:
            field_dict["details"] = details

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.busy_details import BusyDetails  # noqa: PLC0415

        d = dict(src_dict)
        error = BusyError(d.pop("error"))

        def _parse_current_session_id(data: object) -> None | str | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            return cast(None | str | Unset, data)

        current_session_id = _parse_current_session_id(d.pop("currentSessionId", UNSET))

        message = d.pop("message", UNSET)

        _details = d.pop("details", UNSET)
        details: BusyDetails | Unset
        if isinstance(_details, Unset):
            details = UNSET
        else:
            details = BusyDetails.from_dict(_details)

        busy = cls(
            error=error,
            current_session_id=current_session_id,
            message=message,
            details=details,
        )

        busy.additional_properties = d
        return busy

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
