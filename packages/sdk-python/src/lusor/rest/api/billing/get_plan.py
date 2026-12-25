from http import HTTPStatus
from typing import Any

import httpx2

from ... import errors
from ...client import AuthenticatedClient, Client
from ...models.error_response import ErrorResponse
from ...models.get_plan_response_200 import GetPlanResponse200
from ...types import Response


def _get_kwargs() -> dict[str, Any]:

    _kwargs: dict[str, Any] = {
        "method": "get",
        "url": "/v1/billing/plan",
    }

    return _kwargs


def _parse_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> ErrorResponse | GetPlanResponse200 | None:
    if response.status_code == 200:
        response_200 = GetPlanResponse200.from_dict(response.json())

        return response_200

    if response.status_code == 401:
        response_401 = ErrorResponse.from_dict(response.json())

        return response_401

    if client.raise_on_unexpected_status:
        raise errors.UnexpectedStatus(response.status_code, response.content)
    else:
        return None


def _build_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> Response[ErrorResponse | GetPlanResponse200]:
    return Response(
        status_code=HTTPStatus(response.status_code),
        content=response.content,
        headers=response.headers,
        parsed=_parse_response(client=client, response=response),
    )


def sync_detailed(
    *,
    client: AuthenticatedClient | Client,
) -> Response[ErrorResponse | GetPlanResponse200]:
    """Get the plan and credits left

     The account's Lusor plan and the credits it has left. Plan and credits
    belong to the account, so every workspace in it reads the same values.
    Credits are never reported below 0. When `creditsRemaining` is 0, the
    response may also include read-only `githubStarBonus` and
    `socialCreditPack` metadata for a verified workspace with eligible
    unclaimed social onboarding rewards.

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[ErrorResponse | GetPlanResponse200]
    """

    kwargs = _get_kwargs()

    response = client.get_httpx_client().request(
        **kwargs,
    )

    return _build_response(client=client, response=response)


def sync(
    *,
    client: AuthenticatedClient | Client,
) -> ErrorResponse | GetPlanResponse200 | None:
    """Get the plan and credits left

     The account's Lusor plan and the credits it has left. Plan and credits
    belong to the account, so every workspace in it reads the same values.
    Credits are never reported below 0. When `creditsRemaining` is 0, the
    response may also include read-only `githubStarBonus` and
    `socialCreditPack` metadata for a verified workspace with eligible
    unclaimed social onboarding rewards.

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        ErrorResponse | GetPlanResponse200
    """

    return sync_detailed(
        client=client,
    ).parsed


async def asyncio_detailed(
    *,
    client: AuthenticatedClient | Client,
) -> Response[ErrorResponse | GetPlanResponse200]:
    """Get the plan and credits left

     The account's Lusor plan and the credits it has left. Plan and credits
    belong to the account, so every workspace in it reads the same values.
    Credits are never reported below 0. When `creditsRemaining` is 0, the
    response may also include read-only `githubStarBonus` and
    `socialCreditPack` metadata for a verified workspace with eligible
    unclaimed social onboarding rewards.

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[ErrorResponse | GetPlanResponse200]
    """

    kwargs = _get_kwargs()

    response = await client.get_async_httpx_client().request(**kwargs)

    return _build_response(client=client, response=response)


async def asyncio(
    *,
    client: AuthenticatedClient | Client,
) -> ErrorResponse | GetPlanResponse200 | None:
    """Get the plan and credits left

     The account's Lusor plan and the credits it has left. Plan and credits
    belong to the account, so every workspace in it reads the same values.
    Credits are never reported below 0. When `creditsRemaining` is 0, the
    response may also include read-only `githubStarBonus` and
    `socialCreditPack` metadata for a verified workspace with eligible
    unclaimed social onboarding rewards.

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        ErrorResponse | GetPlanResponse200
    """

    return (
        await asyncio_detailed(
            client=client,
        )
    ).parsed
