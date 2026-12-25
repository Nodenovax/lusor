from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar

from attrs import define as _attrs_define

from ..models.device_deploy_preview_input_internet_connection import DeviceDeployPreviewInputInternetConnection
from ..models.device_deploy_preview_input_internet_exit_network import DeviceDeployPreviewInputInternetExitNetwork
from ..types import UNSET, Unset

T = TypeVar("T", bound="DeviceDeployPreviewInput")


@_attrs_define
class DeviceDeployPreviewInput:
    """
    Attributes:
        internet_exit_country (str | Unset): Where the new phone's Internet exits (ISO 3166-1 alpha-2, lowercase).
            Defaults to `us`. One of `rotating` from
            `GET /v1/workspaces/{workspaceId}/internet/locations`; any other
            code answers 400 `unsupported_country`.
        internet_connection (DeviceDeployPreviewInputInternetConnection | Unset): The connection type the phone is
            bought with. `rotating` births the
            phone without a Static IP; `persistent` (and absent) gives it one
            where the country is covered. `byop` connects every new phone to
            one of your saved proxies (`byopProxyId`); it requires an App
            tier with bring-your-own-proxy and does not change the price.
        byop_proxy_id (str | Unset): With `internetConnection: byop` only (required then): the id of one
            of your saved proxies from `GET /v1/proxies?kind=user-provided`.
            An unknown proxy answers 404 `unknown_proxy`; a deactivated one
            409 `proxy_deactivated`; an App tier without bring-your-own-proxy
            402 `tier_limit`.
        internet_exit_network (DeviceDeployPreviewInputInternetExitNetwork | Unset): Optional network type for Cloud
            Android orders with
            `internetConnection: rotating`. Use `home` for a residential IP or
            `mobile` for a carrier IP. Rejected with 400 on non-rotating orders.
            `mobile` is also rejected with 400 when mobile IP is unavailable in
            the chosen country.
        internet_exit_state (str | Unset): Optional state or region slug for Cloud Android orders with
            `internetConnection: rotating` (for example `california`). Input is
            trimmed and lowercased. Rejected with 400 on non-rotating orders or
            unavailable states.
        internet_exit_city (str | Unset): Optional city slug for Cloud Android orders with
            `internetConnection: rotating`. Input is trimmed and lowercased.
            Requires `internetExitState`. Rejected with 400 on non-rotating
            orders, missing `internetExitState`, or unavailable cities.
        internet_exit_asn (int | Unset): Optional Autonomous System Number (`1` to `4294967295`) for Cloud
            Android orders with `internetConnection: rotating`. Rejected with
            400 on non-rotating orders.
        quantity (int | Unset): How many Lusor Phones to add. More than the App tier's free phone
            slots answers 402 `tier_phone_limit`; more than 100 phones on the
            plan answers 409.
             Default: 1.
        device_region (str | Unset): Optional ISO 3166-1 alpha-2 Cloud Android device region
            (case-insensitive). Must be one of `cloudAndroidRegions` from
            `GET /v1/workspaces/{workspaceId}/internet/locations`. Defaults to
            `internetExitCountry` when it is a supported Cloud Android region,
            otherwise `us`. Not supported for `platform: ios`.
    """

    internet_exit_country: str | Unset = UNSET
    internet_connection: DeviceDeployPreviewInputInternetConnection | Unset = UNSET
    byop_proxy_id: str | Unset = UNSET
    internet_exit_network: DeviceDeployPreviewInputInternetExitNetwork | Unset = UNSET
    internet_exit_state: str | Unset = UNSET
    internet_exit_city: str | Unset = UNSET
    internet_exit_asn: int | Unset = UNSET
    quantity: int | Unset = 1
    device_region: str | Unset = UNSET

    def to_dict(self) -> dict[str, Any]:
        internet_exit_country = self.internet_exit_country

        internet_connection: str | Unset = UNSET
        if not isinstance(self.internet_connection, Unset):
            internet_connection = self.internet_connection.value

        byop_proxy_id = self.byop_proxy_id

        internet_exit_network: str | Unset = UNSET
        if not isinstance(self.internet_exit_network, Unset):
            internet_exit_network = self.internet_exit_network.value

        internet_exit_state = self.internet_exit_state

        internet_exit_city = self.internet_exit_city

        internet_exit_asn = self.internet_exit_asn

        quantity = self.quantity

        device_region = self.device_region

        field_dict: dict[str, Any] = {}

        field_dict.update({})
        if internet_exit_country is not UNSET:
            field_dict["internetExitCountry"] = internet_exit_country
        if internet_connection is not UNSET:
            field_dict["internetConnection"] = internet_connection
        if byop_proxy_id is not UNSET:
            field_dict["byopProxyId"] = byop_proxy_id
        if internet_exit_network is not UNSET:
            field_dict["internetExitNetwork"] = internet_exit_network
        if internet_exit_state is not UNSET:
            field_dict["internetExitState"] = internet_exit_state
        if internet_exit_city is not UNSET:
            field_dict["internetExitCity"] = internet_exit_city
        if internet_exit_asn is not UNSET:
            field_dict["internetExitAsn"] = internet_exit_asn
        if quantity is not UNSET:
            field_dict["quantity"] = quantity
        if device_region is not UNSET:
            field_dict["deviceRegion"] = device_region

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        internet_exit_country = d.pop("internetExitCountry", UNSET)

        _internet_connection = d.pop("internetConnection", UNSET)
        internet_connection: DeviceDeployPreviewInputInternetConnection | Unset
        if isinstance(_internet_connection, Unset):
            internet_connection = UNSET
        else:
            internet_connection = DeviceDeployPreviewInputInternetConnection(_internet_connection)

        byop_proxy_id = d.pop("byopProxyId", UNSET)

        _internet_exit_network = d.pop("internetExitNetwork", UNSET)
        internet_exit_network: DeviceDeployPreviewInputInternetExitNetwork | Unset
        if isinstance(_internet_exit_network, Unset):
            internet_exit_network = UNSET
        else:
            internet_exit_network = DeviceDeployPreviewInputInternetExitNetwork(_internet_exit_network)

        internet_exit_state = d.pop("internetExitState", UNSET)

        internet_exit_city = d.pop("internetExitCity", UNSET)

        internet_exit_asn = d.pop("internetExitAsn", UNSET)

        quantity = d.pop("quantity", UNSET)

        device_region = d.pop("deviceRegion", UNSET)

        device_deploy_preview_input = cls(
            internet_exit_country=internet_exit_country,
            internet_connection=internet_connection,
            byop_proxy_id=byop_proxy_id,
            internet_exit_network=internet_exit_network,
            internet_exit_state=internet_exit_state,
            internet_exit_city=internet_exit_city,
            internet_exit_asn=internet_exit_asn,
            quantity=quantity,
            device_region=device_region,
        )

        return device_deploy_preview_input
