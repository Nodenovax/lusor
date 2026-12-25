from http import HTTPStatus
from typing import Any
from urllib.parse import quote
from uuid import UUID

import httpx2

from ... import errors
from ...client import AuthenticatedClient, Client
from ...models.busy import Busy
from ...models.error_response import ErrorResponse
from ...models.validation_error_response import ValidationErrorResponse
from ...models.webhook_test_response import WebhookTestResponse
from ...types import UNSET, Response, Unset


def _get_kwargs(
    id: UUID,
    *,
    workspace_id: UUID | Unset = UNSET,
) -> dict[str, Any]:

    params: dict[str, Any] = {}

    json_workspace_id: str | Unset = UNSET
    if not isinstance(workspace_id, Unset):
        json_workspace_id = str(workspace_id)
    params["workspaceId"] = json_workspace_id

    params = {k: v for k, v in params.items() if v is not UNSET and v is not None}

    _kwargs: dict[str, Any] = {
        "method": "post",
        "url": "/v1/webhooks/{id}/test".format(
            id=quote(str(id), safe=""),
        ),
        "params": params,
    }

    return _kwargs


def _parse_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse | None:
    if response.status_code == 200:
        response_200 = WebhookTestResponse.from_dict(response.json())

        return response_200

    if response.status_code == 400:

        def _parse_response_400(data: object) -> ErrorResponse | ValidationErrorResponse:
            try:
                if not isinstance(data, dict):
                    raise TypeError()
                response_400_type_0 = ValidationErrorResponse.from_dict(data)

                return response_400_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            if not isinstance(data, dict):
                raise TypeError()
            response_400_type_1 = ErrorResponse.from_dict(data)

            return response_400_type_1

        response_400 = _parse_response_400(response.json())

        return response_400

    if response.status_code == 401:
        response_401 = ErrorResponse.from_dict(response.json())

        return response_401

    if response.status_code == 403:
        response_403 = ErrorResponse.from_dict(response.json())

        return response_403

    if response.status_code == 404:
        response_404 = ErrorResponse.from_dict(response.json())

        return response_404

    if response.status_code == 410:
        response_410 = ErrorResponse.from_dict(response.json())

        return response_410

    if response.status_code == 429:
        response_429 = Busy.from_dict(response.json())

        return response_429

    if response.status_code == 503:
        response_503 = ErrorResponse.from_dict(response.json())

        return response_503

    if client.raise_on_unexpected_status:
        raise errors.UnexpectedStatus(response.status_code, response.content)
    else:
        return None


def _build_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> Response[Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse]:
    return Response(
        status_code=HTTPStatus(response.status_code),
        content=response.content,
        headers=response.headers,
        parsed=_parse_response(client=client, response=response),
    )


def sync_detailed(
    id: UUID,
    *,
    client: AuthenticatedClient | Client,
    workspace_id: UUID | Unset = UNSET,
) -> Response[Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse]:
    """Send a synthetic signed test webhook

     Sends one signed `webhook.test` payload in the exact run webhook
    envelope shape to the subscription URL. Rate-limited to 5 requests per
    minute, spends 0 credits, runs no phone, and does not change the
    subscription's failure counters.

    Args:
        id (UUID):
        workspace_id (UUID | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse]
    """

    kwargs = _get_kwargs(
        id=id,
        workspace_id=workspace_id,
    )

    response = client.get_httpx_client().request(
        **kwargs,
    )

    return _build_response(client=client, response=response)


def sync(
    id: UUID,
    *,
    client: AuthenticatedClient | Client,
    workspace_id: UUID | Unset = UNSET,
) -> Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse | None:
    """Send a synthetic signed test webhook

     Sends one signed `webhook.test` payload in the exact run webhook
    envelope shape to the subscription URL. Rate-limited to 5 requests per
    minute, spends 0 credits, runs no phone, and does not change the
    subscription's failure counters.

    Args:
        id (UUID):
        workspace_id (UUID | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse
    """

    return sync_detailed(
        id=id,
        client=client,
        workspace_id=workspace_id,
    ).parsed


async def asyncio_detailed(
    id: UUID,
    *,
    client: AuthenticatedClient | Client,
    workspace_id: UUID | Unset = UNSET,
) -> Response[Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse]:
    """Send a synthetic signed test webhook

     Sends one signed `webhook.test` payload in the exact run webhook
    envelope shape to the subscription URL. Rate-limited to 5 requests per
    minute, spends 0 credits, runs no phone, and does not change the
    subscription's failure counters.

    Args:
        id (UUID):
        workspace_id (UUID | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse]
    """

    kwargs = _get_kwargs(
        id=id,
        workspace_id=workspace_id,
    )

    response = await client.get_async_httpx_client().request(**kwargs)

    return _build_response(client=client, response=response)


async def asyncio(
    id: UUID,
    *,
    client: AuthenticatedClient | Client,
    workspace_id: UUID | Unset = UNSET,
) -> Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse | None:
    """Send a synthetic signed test webhook

     Sends one signed `webhook.test` payload in the exact run webhook
    envelope shape to the subscription URL. Rate-limited to 5 requests per
    minute, spends 0 credits, runs no phone, and does not change the
    subscription's failure counters.

    Args:
        id (UUID):
        workspace_id (UUID | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Busy | ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookTestResponse
    """

    return (
        await asyncio_detailed(
            id=id,
            client=client,
            workspace_id=workspace_id,
        )
    ).parsed
