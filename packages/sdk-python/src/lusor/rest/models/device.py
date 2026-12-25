from __future__ import annotations

import datetime
from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.device_driver import DeviceDriver
from ..models.device_install_mode import DeviceInstallMode
from ..models.device_iphone_route_kind import DeviceIphoneRouteKind
from ..models.device_pad_kind_type_1 import DevicePadKindType1
from ..models.device_pad_kind_type_2_type_1 import DevicePadKindType2Type1
from ..models.device_pad_kind_type_3_type_1 import DevicePadKindType3Type1
from ..models.device_plan_id import DevicePlanId
from ..models.device_route_kind import DeviceRouteKind
from ..models.device_tier_type_1 import DeviceTierType1
from ..models.device_tier_type_2_type_1 import DeviceTierType2Type1
from ..models.device_tier_type_3_type_1 import DeviceTierType3Type1
from ..models.device_timed_power_state_type_1 import DeviceTimedPowerStateType1
from ..models.device_timed_power_state_type_2_type_1 import DeviceTimedPowerStateType2Type1
from ..models.device_timed_power_state_type_3_type_1 import DeviceTimedPowerStateType3Type1
from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.device_prepaid_billing import DevicePrepaidBilling
    from ..models.device_route import DeviceRoute


T = TypeVar("T", bound="Device")


@_attrs_define
class Device:
    """
    Attributes:
        id (str):
        name (None | str): Live name when connected; last-known name or device id when offline.
        tier (DeviceTierType1 | DeviceTierType2Type1 | DeviceTierType3Type1 | None): Pairing/provisioning class. Null
            only for forward compatibility.
        plan_id (DevicePlanId): The device's plan. `hourly` is a pay-as-you-go cloud Android phone. `cloud_iphone` is a
            hosted virtual iPhone. `unknown` marks older rows without a recorded plan.
        install_mode (DeviceInstallMode): How apps get onto the phone. `vphone_catalog`: a Cloud iPhone; pick an app
            from `GET /v1/catalog/ios` and install it with `POST …/installs`. `android_catalog`: a Lusor cloud Android;
            install from `GET /v1/catalog/apps`. `agent_app_store`: the agent installs from the phone's own app store.
        paired_at (datetime.datetime): Durable pairing timestamp.
        connected (bool): Whether the device is connected to Lusor right now.
        pad_kind (DevicePadKindType1 | DevicePadKindType2Type1 | DevicePadKindType3Type1 | None | Unset): Present as
            `timed` on pay-as-you-go cloud Android phones; omitted on other devices.
        timed_power_state (DeviceTimedPowerStateType1 | DeviceTimedPowerStateType2Type1 |
            DeviceTimedPowerStateType3Type1 | None | Unset): Current power state of a pay-as-you-go cloud Android phone
            (`booting`, `running`, or `paused`).
        timed_paused_at (datetime.datetime | None | Unset): When a paused pay-as-you-go cloud Android phone was paused;
            null while running or booting.
        timed_delete_at (datetime.datetime | None | Unset): When a paused pay-as-you-go cloud Android phone will be
            automatically deleted (7 days after pause); null while running or booting.
        timed_pause_warned_at (datetime.datetime | None | Unset): When the pre-deletion pause warning email was sent for
            a paused pay-as-you-go phone; null if not sent.
        prepaid_billing (DevicePrepaidBilling | Unset):
        platform (str | Unset): Live platform, or validated last-known platform while offline.
        android_version (None | str | Unset): Live-only; omitted while the device is offline.
        api_level (int | None | Unset): Live-only; omitted while the device is offline.
        app_version (None | str | Unset): Live-only; omitted while the device is offline.
        connected_at (int | Unset): Unix timestamp (seconds), live-only.
        last_seen (int | Unset): Unix timestamp (seconds), live-only.
        paused (bool | Unset): The phone is paused on every route; tasks and commands on it fail with `device_paused`.
        paused_at (datetime.datetime | None | Unset): When the phone was paused; null while it is not.
        driver (DeviceDriver | Unset): The route Lusor drives the phone through. `auto` takes the first
            connected route whose `attention` is not `paused` or `disabled`, in
            the order `lusor_link`, `mac`, `linux_cli`, `webusb`. Any other value
            pins the phone to that route: while it is not connected or is in
            `disabledRoutes`, tasks fail with `device_route_unavailable`. Only an
            iPhone takes a value other than `auto`.
        disabled_routes (list[DeviceIphoneRouteKind] | Unset): The iPhone connections switched off; Lusor never drives
            the phone over one of them.
        active_route (DeviceRouteKind | None | Unset): The route Lusor uses for the phone now; null when none is
            connected.
        routes (list[DeviceRoute] | Unset): The phone's connected routes; empty while it is offline.
    """

    id: str
    name: None | str
    tier: DeviceTierType1 | DeviceTierType2Type1 | DeviceTierType3Type1 | None
    plan_id: DevicePlanId
    install_mode: DeviceInstallMode
    paired_at: datetime.datetime
    connected: bool
    pad_kind: DevicePadKindType1 | DevicePadKindType2Type1 | DevicePadKindType3Type1 | None | Unset = UNSET
    timed_power_state: (
        DeviceTimedPowerStateType1 | DeviceTimedPowerStateType2Type1 | DeviceTimedPowerStateType3Type1 | None | Unset
    ) = UNSET
    timed_paused_at: datetime.datetime | None | Unset = UNSET
    timed_delete_at: datetime.datetime | None | Unset = UNSET
    timed_pause_warned_at: datetime.datetime | None | Unset = UNSET
    prepaid_billing: DevicePrepaidBilling | Unset = UNSET
    platform: str | Unset = UNSET
    android_version: None | str | Unset = UNSET
    api_level: int | None | Unset = UNSET
    app_version: None | str | Unset = UNSET
    connected_at: int | Unset = UNSET
    last_seen: int | Unset = UNSET
    paused: bool | Unset = UNSET
    paused_at: datetime.datetime | None | Unset = UNSET
    driver: DeviceDriver | Unset = UNSET
    disabled_routes: list[DeviceIphoneRouteKind] | Unset = UNSET
    active_route: DeviceRouteKind | None | Unset = UNSET
    routes: list[DeviceRoute] | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        id = self.id

        name: None | str
        name = self.name

        tier: None | str
        if isinstance(self.tier, DeviceTierType1):
            tier = self.tier.value
        elif isinstance(self.tier, DeviceTierType2Type1):
            tier = self.tier.value
        elif isinstance(self.tier, DeviceTierType3Type1):
            tier = self.tier.value
        else:
            tier = self.tier

        plan_id = self.plan_id.value

        install_mode = self.install_mode.value

        paired_at = self.paired_at.isoformat()

        connected = self.connected

        pad_kind: None | str | Unset
        if isinstance(self.pad_kind, Unset):
            pad_kind = UNSET
        elif isinstance(self.pad_kind, DevicePadKindType1):
            pad_kind = self.pad_kind.value
        elif isinstance(self.pad_kind, DevicePadKindType2Type1):
            pad_kind = self.pad_kind.value
        elif isinstance(self.pad_kind, DevicePadKindType3Type1):
            pad_kind = self.pad_kind.value
        else:
            pad_kind = self.pad_kind

        timed_power_state: None | str | Unset
        if isinstance(self.timed_power_state, Unset):
            timed_power_state = UNSET
        elif isinstance(self.timed_power_state, DeviceTimedPowerStateType1):
            timed_power_state = self.timed_power_state.value
        elif isinstance(self.timed_power_state, DeviceTimedPowerStateType2Type1):
            timed_power_state = self.timed_power_state.value
        elif isinstance(self.timed_power_state, DeviceTimedPowerStateType3Type1):
            timed_power_state = self.timed_power_state.value
        else:
            timed_power_state = self.timed_power_state

        timed_paused_at: None | str | Unset
        if isinstance(self.timed_paused_at, Unset):
            timed_paused_at = UNSET
        elif isinstance(self.timed_paused_at, datetime.datetime):
            timed_paused_at = self.timed_paused_at.isoformat()
        else:
            timed_paused_at = self.timed_paused_at

        timed_delete_at: None | str | Unset
        if isinstance(self.timed_delete_at, Unset):
            timed_delete_at = UNSET
        elif isinstance(self.timed_delete_at, datetime.datetime):
            timed_delete_at = self.timed_delete_at.isoformat()
        else:
            timed_delete_at = self.timed_delete_at

        timed_pause_warned_at: None | str | Unset
        if isinstance(self.timed_pause_warned_at, Unset):
            timed_pause_warned_at = UNSET
        elif isinstance(self.timed_pause_warned_at, datetime.datetime):
            timed_pause_warned_at = self.timed_pause_warned_at.isoformat()
        else:
            timed_pause_warned_at = self.timed_pause_warned_at

        prepaid_billing: dict[str, Any] | Unset = UNSET
        if not isinstance(self.prepaid_billing, Unset):
            prepaid_billing = self.prepaid_billing.to_dict()

        platform = self.platform

        android_version: None | str | Unset
        if isinstance(self.android_version, Unset):
            android_version = UNSET
        else:
            android_version = self.android_version

        api_level: int | None | Unset
        if isinstance(self.api_level, Unset):
            api_level = UNSET
        else:
            api_level = self.api_level

        app_version: None | str | Unset
        if isinstance(self.app_version, Unset):
            app_version = UNSET
        else:
            app_version = self.app_version

        connected_at = self.connected_at

        last_seen = self.last_seen

        paused = self.paused

        paused_at: None | str | Unset
        if isinstance(self.paused_at, Unset):
            paused_at = UNSET
        elif isinstance(self.paused_at, datetime.datetime):
            paused_at = self.paused_at.isoformat()
        else:
            paused_at = self.paused_at

        driver: str | Unset = UNSET
        if not isinstance(self.driver, Unset):
            driver = self.driver.value

        disabled_routes: list[str] | Unset = UNSET
        if not isinstance(self.disabled_routes, Unset):
            disabled_routes = []
            for disabled_routes_item_data in self.disabled_routes:
                disabled_routes_item = disabled_routes_item_data.value
                disabled_routes.append(disabled_routes_item)

        active_route: None | str | Unset
        if isinstance(self.active_route, Unset):
            active_route = UNSET
        elif isinstance(self.active_route, DeviceRouteKind):
            active_route = self.active_route.value
        else:
            active_route = self.active_route

        routes: list[dict[str, Any]] | Unset = UNSET
        if not isinstance(self.routes, Unset):
            routes = []
            for routes_item_data in self.routes:
                routes_item = routes_item_data.to_dict()
                routes.append(routes_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "id": id,
                "name": name,
                "tier": tier,
                "planId": plan_id,
                "installMode": install_mode,
                "pairedAt": paired_at,
                "connected": connected,
            }
        )
        if pad_kind is not UNSET:
            field_dict["padKind"] = pad_kind
        if timed_power_state is not UNSET:
            field_dict["timedPowerState"] = timed_power_state
        if timed_paused_at is not UNSET:
            field_dict["timedPausedAt"] = timed_paused_at
        if timed_delete_at is not UNSET:
            field_dict["timedDeleteAt"] = timed_delete_at
        if timed_pause_warned_at is not UNSET:
            field_dict["timedPauseWarnedAt"] = timed_pause_warned_at
        if prepaid_billing is not UNSET:
            field_dict["prepaidBilling"] = prepaid_billing
        if platform is not UNSET:
            field_dict["platform"] = platform
        if android_version is not UNSET:
            field_dict["androidVersion"] = android_version
        if api_level is not UNSET:
            field_dict["apiLevel"] = api_level
        if app_version is not UNSET:
            field_dict["appVersion"] = app_version
        if connected_at is not UNSET:
            field_dict["connectedAt"] = connected_at
        if last_seen is not UNSET:
            field_dict["lastSeen"] = last_seen
        if paused is not UNSET:
            field_dict["paused"] = paused
        if paused_at is not UNSET:
            field_dict["pausedAt"] = paused_at
        if driver is not UNSET:
            field_dict["driver"] = driver
        if disabled_routes is not UNSET:
            field_dict["disabledRoutes"] = disabled_routes
        if active_route is not UNSET:
            field_dict["activeRoute"] = active_route
        if routes is not UNSET:
            field_dict["routes"] = routes

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.device_prepaid_billing import DevicePrepaidBilling  # noqa: PLC0415
        from ..models.device_route import DeviceRoute  # noqa: PLC0415

        d = dict(src_dict)
        id = d.pop("id")

        def _parse_name(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        name = _parse_name(d.pop("name"))

        def _parse_tier(data: object) -> DeviceTierType1 | DeviceTierType2Type1 | DeviceTierType3Type1 | None:
            if data is None:
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                tier_type_1 = DeviceTierType1(data)

                return tier_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            try:
                if not isinstance(data, str):
                    raise TypeError()
                tier_type_2_type_1 = DeviceTierType2Type1(data)

                return tier_type_2_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            try:
                if not isinstance(data, str):
                    raise TypeError()
                tier_type_3_type_1 = DeviceTierType3Type1(data)

                return tier_type_3_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(DeviceTierType1 | DeviceTierType2Type1 | DeviceTierType3Type1 | None, data)

        tier = _parse_tier(d.pop("tier"))

        plan_id = DevicePlanId(d.pop("planId"))

        install_mode = DeviceInstallMode(d.pop("installMode"))

        paired_at = datetime.datetime.fromisoformat(d.pop("pairedAt"))

        connected = d.pop("connected")

        def _parse_pad_kind(
            data: object,
        ) -> DevicePadKindType1 | DevicePadKindType2Type1 | DevicePadKindType3Type1 | None | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                pad_kind_type_1 = DevicePadKindType1(data)

                return pad_kind_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            try:
                if not isinstance(data, str):
                    raise TypeError()
                pad_kind_type_2_type_1 = DevicePadKindType2Type1(data)

                return pad_kind_type_2_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            try:
                if not isinstance(data, str):
                    raise TypeError()
                pad_kind_type_3_type_1 = DevicePadKindType3Type1(data)

                return pad_kind_type_3_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(DevicePadKindType1 | DevicePadKindType2Type1 | DevicePadKindType3Type1 | None | Unset, data)

        pad_kind = _parse_pad_kind(d.pop("padKind", UNSET))

        def _parse_timed_power_state(
            data: object,
        ) -> (
            DeviceTimedPowerStateType1
            | DeviceTimedPowerStateType2Type1
            | DeviceTimedPowerStateType3Type1
            | None
            | Unset
        ):
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                timed_power_state_type_1 = DeviceTimedPowerStateType1(data)

                return timed_power_state_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            try:
                if not isinstance(data, str):
                    raise TypeError()
                timed_power_state_type_2_type_1 = DeviceTimedPowerStateType2Type1(data)

                return timed_power_state_type_2_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            try:
                if not isinstance(data, str):
                    raise TypeError()
                timed_power_state_type_3_type_1 = DeviceTimedPowerStateType3Type1(data)

                return timed_power_state_type_3_type_1
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(
                DeviceTimedPowerStateType1
                | DeviceTimedPowerStateType2Type1
                | DeviceTimedPowerStateType3Type1
                | None
                | Unset,
                data,
            )

        timed_power_state = _parse_timed_power_state(d.pop("timedPowerState", UNSET))

        def _parse_timed_paused_at(data: object) -> datetime.datetime | None | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                timed_paused_at_type_0 = datetime.datetime.fromisoformat(data)

                return timed_paused_at_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None | Unset, data)

        timed_paused_at = _parse_timed_paused_at(d.pop("timedPausedAt", UNSET))

        def _parse_timed_delete_at(data: object) -> datetime.datetime | None | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                timed_delete_at_type_0 = datetime.datetime.fromisoformat(data)

                return timed_delete_at_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None | Unset, data)

        timed_delete_at = _parse_timed_delete_at(d.pop("timedDeleteAt", UNSET))

        def _parse_timed_pause_warned_at(data: object) -> datetime.datetime | None | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                timed_pause_warned_at_type_0 = datetime.datetime.fromisoformat(data)

                return timed_pause_warned_at_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None | Unset, data)

        timed_pause_warned_at = _parse_timed_pause_warned_at(d.pop("timedPauseWarnedAt", UNSET))

        _prepaid_billing = d.pop("prepaidBilling", UNSET)
        prepaid_billing: DevicePrepaidBilling | Unset
        if isinstance(_prepaid_billing, Unset):
            prepaid_billing = UNSET
        else:
            prepaid_billing = DevicePrepaidBilling.from_dict(_prepaid_billing)

        platform = d.pop("platform", UNSET)

        def _parse_android_version(data: object) -> None | str | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            return cast(None | str | Unset, data)

        android_version = _parse_android_version(d.pop("androidVersion", UNSET))

        def _parse_api_level(data: object) -> int | None | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            return cast(int | None | Unset, data)

        api_level = _parse_api_level(d.pop("apiLevel", UNSET))

        def _parse_app_version(data: object) -> None | str | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            return cast(None | str | Unset, data)

        app_version = _parse_app_version(d.pop("appVersion", UNSET))

        connected_at = d.pop("connectedAt", UNSET)

        last_seen = d.pop("lastSeen", UNSET)

        paused = d.pop("paused", UNSET)

        def _parse_paused_at(data: object) -> datetime.datetime | None | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                paused_at_type_0 = datetime.datetime.fromisoformat(data)

                return paused_at_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None | Unset, data)

        paused_at = _parse_paused_at(d.pop("pausedAt", UNSET))

        _driver = d.pop("driver", UNSET)
        driver: DeviceDriver | Unset
        if isinstance(_driver, Unset):
            driver = UNSET
        else:
            driver = DeviceDriver(_driver)

        _disabled_routes = d.pop("disabledRoutes", UNSET)
        disabled_routes: list[DeviceIphoneRouteKind] | Unset = UNSET
        if _disabled_routes is not UNSET:
            disabled_routes = []
            for disabled_routes_item_data in _disabled_routes:
                disabled_routes_item = DeviceIphoneRouteKind(disabled_routes_item_data)

                disabled_routes.append(disabled_routes_item)

        def _parse_active_route(data: object) -> DeviceRouteKind | None | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                active_route_type_0 = DeviceRouteKind(data)

                return active_route_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(DeviceRouteKind | None | Unset, data)

        active_route = _parse_active_route(d.pop("activeRoute", UNSET))

        _routes = d.pop("routes", UNSET)
        routes: list[DeviceRoute] | Unset = UNSET
        if _routes is not UNSET:
            routes = []
            for routes_item_data in _routes:
                routes_item = DeviceRoute.from_dict(routes_item_data)

                routes.append(routes_item)

        device = cls(
            id=id,
            name=name,
            tier=tier,
            plan_id=plan_id,
            install_mode=install_mode,
            paired_at=paired_at,
            connected=connected,
            pad_kind=pad_kind,
            timed_power_state=timed_power_state,
            timed_paused_at=timed_paused_at,
            timed_delete_at=timed_delete_at,
            timed_pause_warned_at=timed_pause_warned_at,
            prepaid_billing=prepaid_billing,
            platform=platform,
            android_version=android_version,
            api_level=api_level,
            app_version=app_version,
            connected_at=connected_at,
            last_seen=last_seen,
            paused=paused,
            paused_at=paused_at,
            driver=driver,
            disabled_routes=disabled_routes,
            active_route=active_route,
            routes=routes,
        )

        device.additional_properties = d
        return device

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
