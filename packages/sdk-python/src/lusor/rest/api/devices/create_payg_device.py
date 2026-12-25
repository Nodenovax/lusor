from http import HTTPStatus
from typing import Any
from urllib.parse import quote
from uuid import UUID

import httpx2

from ... import errors
from ...client import AuthenticatedClient, Client
from ...models.create_payg_device_response_202 import CreatePaygDeviceResponse202
from ...models.error_response import ErrorResponse
from ...models.payg_device_create_request import PaygDeviceCreateRequest
from ...types import UNSET, Response, Unset


def _get_kwargs(
    workspace_id: UUID,
    *,
    body: PaygDeviceCreateRequest | Unset = UNSET,
    idempotency_key: str | Unset = UNSET,
) -> dict[str, Any]:
    headers: dict[str, Any] = {}
    if not isinstance(idempotency_key, Unset):
        headers["Idempotency-Key"] = idempotency_key

    _kwargs: dict[str, Any] = {
        "method": "post",
        "url": "/v1/workspaces/{workspace_id}/devices/payg".format(
            workspace_id=quote(str(workspace_id), safe=""),
        ),
    }

    if not isinstance(body, Unset):
        _kwargs["json"] = body.to_dict()

    headers["Content-Type"] = "application/json"

    _kwargs["headers"] = headers
    return _kwargs


def _parse_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> CreatePaygDeviceResponse202 | ErrorResponse | None:
    if response.status_code == 202:
        response_202 = CreatePaygDeviceResponse202.from_dict(response.json())

        return response_202

    if response.status_code == 400:
        response_400 = ErrorResponse.from_dict(response.json())

        return response_400

    if response.status_code == 401:
        response_401 = ErrorResponse.from_dict(response.json())

        return response_401

    if response.status_code == 402:
        response_402 = ErrorResponse.from_dict(response.json())

        return response_402

    if response.status_code == 403:
        response_403 = ErrorResponse.from_dict(response.json())

        return response_403

    if response.status_code == 404:
        response_404 = ErrorResponse.from_dict(response.json())

        return response_404

    if response.status_code == 408:
        response_408 = ErrorResponse.from_dict(response.json())

        return response_408

    if response.status_code == 409:
        response_409 = ErrorResponse.from_dict(response.json())

        return response_409

    if response.status_code == 503:
        response_503 = ErrorResponse.from_dict(response.json())

        return response_503

    if client.raise_on_unexpected_status:
        raise errors.UnexpectedStatus(response.status_code, response.content)
    else:
        return None


def _build_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> Response[CreatePaygDeviceResponse202 | ErrorResponse]:
    return Response(
        status_code=HTTPStatus(response.status_code),
        content=response.content,
        headers=response.headers,
        parsed=_parse_response(client=client, response=response),
    )


def sync_detailed(
    workspace_id: UUID,
    *,
    client: AuthenticatedClient | Client,
    body: PaygDeviceCreateRequest | Unset = UNSET,
    idempotency_key: str | Unset = UNSET,
) -> Response[CreatePaygDeviceResponse202 | ErrorResponse]:
    """Create a pay-as-you-go cloud Android phone

     Creates and starts provisioning a pay-as-you-go cloud Android phone in
    the workspace.

    Pay-as-you-go requires a one-time top up minimum $5. Purchased credits
    can be used for all Lusor resources. Paid plans unlock pay-as-you-go
    automatically.

    Powered-on pay-as-you-go phones are metered at 20 credits/min and
    require at least 20 credits to start or resume. Paused phones are free
    for 7 days, receive a warning before day 7, and are automatically
    deleted after 7 days paused. Pay-as-you-go phones use managed rotating
    Internet routing in the selected `country` (default `us`, from
    `cloudAndroidRegions` on `GET /v1/workspaces/{workspaceId}/internet/locations`).

    Send an `Idempotency-Key` header so network retries return the same
    `deviceId` without creating a second phone.

    Args:
        workspace_id (UUID):
        idempotency_key (str | Unset):
        body (PaygDeviceCreateRequest | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[CreatePaygDeviceResponse202 | ErrorResponse]
    """

    kwargs = _get_kwargs(
        workspace_id=workspace_id,
        body=body,
        idempotency_key=idempotency_key,
    )

    response = client.get_httpx_client().request(
        **kwargs,
    )

    return _build_response(client=client, response=response)


def sync(
    workspace_id: UUID,
    *,
    client: AuthenticatedClient | Client,
    body: PaygDeviceCreateRequest | Unset = UNSET,
    idempotency_key: str | Unset = UNSET,
) -> CreatePaygDeviceResponse202 | ErrorResponse | None:
    """Create a pay-as-you-go cloud Android phone

     Creates and starts provisioning a pay-as-you-go cloud Android phone in
    the workspace.

    Pay-as-you-go requires a one-time top up minimum $5. Purchased credits
    can be used for all Lusor resources. Paid plans unlock pay-as-you-go
    automatically.

    Powered-on pay-as-you-go phones are metered at 20 credits/min and
    require at least 20 credits to start or resume. Paused phones are free
    for 7 days, receive a warning before day 7, and are automatically
    deleted after 7 days paused. Pay-as-you-go phones use managed rotating
    Internet routing in the selected `country` (default `us`, from
    `cloudAndroidRegions` on `GET /v1/workspaces/{workspaceId}/internet/locations`).

    Send an `Idempotency-Key` header so network retries return the same
    `deviceId` without creating a second phone.

    Args:
        workspace_id (UUID):
        idempotency_key (str | Unset):
        body (PaygDeviceCreateRequest | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        CreatePaygDeviceResponse202 | ErrorResponse
    """

    return sync_detailed(
        workspace_id=workspace_id,
        client=client,
        body=body,
        idempotency_key=idempotency_key,
    ).parsed


async def asyncio_detailed(
    workspace_id: UUID,
    *,
    client: AuthenticatedClient | Client,
    body: PaygDeviceCreateRequest | Unset = UNSET,
    idempotency_key: str | Unset = UNSET,
) -> Response[CreatePaygDeviceResponse202 | ErrorResponse]:
    """Create a pay-as-you-go cloud Android phone

     Creates and starts provisioning a pay-as-you-go cloud Android phone in
    the workspace.

    Pay-as-you-go requires a one-time top up minimum $5. Purchased credits
    can be used for all Lusor resources. Paid plans unlock pay-as-you-go
    automatically.

    Powered-on pay-as-you-go phones are metered at 20 credits/min and
    require at least 20 credits to start or resume. Paused phones are free
    for 7 days, receive a warning before day 7, and are automatically
    deleted after 7 days paused. Pay-as-you-go phones use managed rotating
    Internet routing in the selected `country` (default `us`, from
    `cloudAndroidRegions` on `GET /v1/workspaces/{workspaceId}/internet/locations`).

    Send an `Idempotency-Key` header so network retries return the same
    `deviceId` without creating a second phone.

    Args:
        workspace_id (UUID):
        idempotency_key (str | Unset):
        body (PaygDeviceCreateRequest | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[CreatePaygDeviceResponse202 | ErrorResponse]
    """

    kwargs = _get_kwargs(
        workspace_id=workspace_id,
        body=body,
        idempotency_key=idempotency_key,
    )

    response = await client.get_async_httpx_client().request(**kwargs)

    return _build_response(client=client, response=response)


async def asyncio(
    workspace_id: UUID,
    *,
    client: AuthenticatedClient | Client,
    body: PaygDeviceCreateRequest | Unset = UNSET,
    idempotency_key: str | Unset = UNSET,
) -> CreatePaygDeviceResponse202 | ErrorResponse | None:
    """Create a pay-as-you-go cloud Android phone

     Creates and starts provisioning a pay-as-you-go cloud Android phone in
    the workspace.

    Pay-as-you-go requires a one-time top up minimum $5. Purchased credits
    can be used for all Lusor resources. Paid plans unlock pay-as-you-go
    automatically.

    Powered-on pay-as-you-go phones are metered at 20 credits/min and
    require at least 20 credits to start or resume. Paused phones are free
    for 7 days, receive a warning before day 7, and are automatically
    deleted after 7 days paused. Pay-as-you-go phones use managed rotating
    Internet routing in the selected `country` (default `us`, from
    `cloudAndroidRegions` on `GET /v1/workspaces/{workspaceId}/internet/locations`).

    Send an `Idempotency-Key` header so network retries return the same
    `deviceId` without creating a second phone.

    Args:
        workspace_id (UUID):
        idempotency_key (str | Unset):
        body (PaygDeviceCreateRequest | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        CreatePaygDeviceResponse202 | ErrorResponse
    """

    return (
        await asyncio_detailed(
            workspace_id=workspace_id,
            client=client,
            body=body,
            idempotency_key=idempotency_key,
        )
    ).parsed
