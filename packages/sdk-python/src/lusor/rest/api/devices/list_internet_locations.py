from http import HTTPStatus
from typing import Any
from urllib.parse import quote
from uuid import UUID

import httpx2

from ... import errors
from ...client import AuthenticatedClient, Client
from ...models.error_response import ErrorResponse
from ...models.list_internet_locations_response_200 import ListInternetLocationsResponse200
from ...types import Response


def _get_kwargs(
    workspace_id: UUID,
) -> dict[str, Any]:

    _kwargs: dict[str, Any] = {
        "method": "get",
        "url": "/v1/workspaces/{workspace_id}/internet/locations".format(
            workspace_id=quote(str(workspace_id), safe=""),
        ),
    }

    return _kwargs


def _parse_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> ErrorResponse | ListInternetLocationsResponse200 | None:
    if response.status_code == 200:
        response_200 = ListInternetLocationsResponse200.from_dict(response.json())

        return response_200

    if response.status_code == 401:
        response_401 = ErrorResponse.from_dict(response.json())

        return response_401

    if response.status_code == 404:
        response_404 = ErrorResponse.from_dict(response.json())

        return response_404

    if client.raise_on_unexpected_status:
        raise errors.UnexpectedStatus(response.status_code, response.content)
    else:
        return None


def _build_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> Response[ErrorResponse | ListInternetLocationsResponse200]:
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
) -> Response[ErrorResponse | ListInternetLocationsResponse200]:
    """List the countries a Lusor Phone's Internet can exit from

     `rotating`: the countries a phone can be bought in or moved to on the
    residential route. `persistent`: the countries a static IP is sold in.
    `cloudAndroidRegions`: the approved countries for Cloud Android device
    regions (monthly and pay-as-you-go). ISO 3166-1 alpha-2 codes,
    lowercase. Any other country answers 400 `unsupported_country` at
    purchase and on a location change.

    Args:
        workspace_id (UUID):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[ErrorResponse | ListInternetLocationsResponse200]
    """

    kwargs = _get_kwargs(
        workspace_id=workspace_id,
    )

    response = client.get_httpx_client().request(
        **kwargs,
    )

    return _build_response(client=client, response=response)


def sync(
    workspace_id: UUID,
    *,
    client: AuthenticatedClient | Client,
) -> ErrorResponse | ListInternetLocationsResponse200 | None:
    """List the countries a Lusor Phone's Internet can exit from

     `rotating`: the countries a phone can be bought in or moved to on the
    residential route. `persistent`: the countries a static IP is sold in.
    `cloudAndroidRegions`: the approved countries for Cloud Android device
    regions (monthly and pay-as-you-go). ISO 3166-1 alpha-2 codes,
    lowercase. Any other country answers 400 `unsupported_country` at
    purchase and on a location change.

    Args:
        workspace_id (UUID):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        ErrorResponse | ListInternetLocationsResponse200
    """

    return sync_detailed(
        workspace_id=workspace_id,
        client=client,
    ).parsed


async def asyncio_detailed(
    workspace_id: UUID,
    *,
    client: AuthenticatedClient | Client,
) -> Response[ErrorResponse | ListInternetLocationsResponse200]:
    """List the countries a Lusor Phone's Internet can exit from

     `rotating`: the countries a phone can be bought in or moved to on the
    residential route. `persistent`: the countries a static IP is sold in.
    `cloudAndroidRegions`: the approved countries for Cloud Android device
    regions (monthly and pay-as-you-go). ISO 3166-1 alpha-2 codes,
    lowercase. Any other country answers 400 `unsupported_country` at
    purchase and on a location change.

    Args:
        workspace_id (UUID):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[ErrorResponse | ListInternetLocationsResponse200]
    """

    kwargs = _get_kwargs(
        workspace_id=workspace_id,
    )

    response = await client.get_async_httpx_client().request(**kwargs)

    return _build_response(client=client, response=response)


async def asyncio(
    workspace_id: UUID,
    *,
    client: AuthenticatedClient | Client,
) -> ErrorResponse | ListInternetLocationsResponse200 | None:
    """List the countries a Lusor Phone's Internet can exit from

     `rotating`: the countries a phone can be bought in or moved to on the
    residential route. `persistent`: the countries a static IP is sold in.
    `cloudAndroidRegions`: the approved countries for Cloud Android device
    regions (monthly and pay-as-you-go). ISO 3166-1 alpha-2 codes,
    lowercase. Any other country answers 400 `unsupported_country` at
    purchase and on a location change.

    Args:
        workspace_id (UUID):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        ErrorResponse | ListInternetLocationsResponse200
    """

    return (
        await asyncio_detailed(
            workspace_id=workspace_id,
            client=client,
        )
    ).parsed
