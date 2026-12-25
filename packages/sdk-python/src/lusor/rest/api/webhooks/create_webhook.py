from http import HTTPStatus
from typing import Any

import httpx2

from ... import errors
from ...client import AuthenticatedClient, Client
from ...models.error_response import ErrorResponse
from ...models.validation_error_response import ValidationErrorResponse
from ...models.webhook_create_input import WebhookCreateInput
from ...models.webhook_created_response import WebhookCreatedResponse
from ...types import Response


def _get_kwargs(
    *,
    body: WebhookCreateInput,
) -> dict[str, Any]:
    headers: dict[str, Any] = {}

    _kwargs: dict[str, Any] = {
        "method": "post",
        "url": "/v1/webhooks",
    }

    _kwargs["json"] = body.to_dict()

    headers["Content-Type"] = "application/json"

    _kwargs["headers"] = headers
    return _kwargs


def _parse_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse | None:
    if response.status_code == 201:
        response_201 = WebhookCreatedResponse.from_dict(response.json())

        return response_201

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

    if response.status_code == 409:
        response_409 = ErrorResponse.from_dict(response.json())

        return response_409

    if response.status_code == 410:
        response_410 = ErrorResponse.from_dict(response.json())

        return response_410

    if response.status_code == 500:
        response_500 = ErrorResponse.from_dict(response.json())

        return response_500

    if response.status_code == 503:
        response_503 = ErrorResponse.from_dict(response.json())

        return response_503

    if client.raise_on_unexpected_status:
        raise errors.UnexpectedStatus(response.status_code, response.content)
    else:
        return None


def _build_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse]:
    return Response(
        status_code=HTTPStatus(response.status_code),
        content=response.content,
        headers=response.headers,
        parsed=_parse_response(client=client, response=response),
    )


def sync_detailed(
    *,
    client: AuthenticatedClient | Client,
    body: WebhookCreateInput,
) -> Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse]:
    """Create a run webhook subscription

     Creates a workspace-scoped webhook subscription for completed and failed
    runs (`run.completed`, `run.failed`). Returns the generated
    `signingSecret` once. Each workspace may have at most 10 active
    subscriptions.

    `url` must use `https://`, be at most 2,048 characters, carry no
    credentials or whitespace, and target a public host. Lusor stores and
    returns the normalized URL verbatim and rejects duplicate normalized
    URLs within the same workspace with HTTP 409 (`webhook_url_exists`).

    Args:
        body (WebhookCreateInput):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse]
    """

    kwargs = _get_kwargs(
        body=body,
    )

    response = client.get_httpx_client().request(
        **kwargs,
    )

    return _build_response(client=client, response=response)


def sync(
    *,
    client: AuthenticatedClient | Client,
    body: WebhookCreateInput,
) -> ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse | None:
    """Create a run webhook subscription

     Creates a workspace-scoped webhook subscription for completed and failed
    runs (`run.completed`, `run.failed`). Returns the generated
    `signingSecret` once. Each workspace may have at most 10 active
    subscriptions.

    `url` must use `https://`, be at most 2,048 characters, carry no
    credentials or whitespace, and target a public host. Lusor stores and
    returns the normalized URL verbatim and rejects duplicate normalized
    URLs within the same workspace with HTTP 409 (`webhook_url_exists`).

    Args:
        body (WebhookCreateInput):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse
    """

    return sync_detailed(
        client=client,
        body=body,
    ).parsed


async def asyncio_detailed(
    *,
    client: AuthenticatedClient | Client,
    body: WebhookCreateInput,
) -> Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse]:
    """Create a run webhook subscription

     Creates a workspace-scoped webhook subscription for completed and failed
    runs (`run.completed`, `run.failed`). Returns the generated
    `signingSecret` once. Each workspace may have at most 10 active
    subscriptions.

    `url` must use `https://`, be at most 2,048 characters, carry no
    credentials or whitespace, and target a public host. Lusor stores and
    returns the normalized URL verbatim and rejects duplicate normalized
    URLs within the same workspace with HTTP 409 (`webhook_url_exists`).

    Args:
        body (WebhookCreateInput):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse]
    """

    kwargs = _get_kwargs(
        body=body,
    )

    response = await client.get_async_httpx_client().request(**kwargs)

    return _build_response(client=client, response=response)


async def asyncio(
    *,
    client: AuthenticatedClient | Client,
    body: WebhookCreateInput,
) -> ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse | None:
    """Create a run webhook subscription

     Creates a workspace-scoped webhook subscription for completed and failed
    runs (`run.completed`, `run.failed`). Returns the generated
    `signingSecret` once. Each workspace may have at most 10 active
    subscriptions.

    `url` must use `https://`, be at most 2,048 characters, carry no
    credentials or whitespace, and target a public host. Lusor stores and
    returns the normalized URL verbatim and rejects duplicate normalized
    URLs within the same workspace with HTTP 409 (`webhook_url_exists`).

    Args:
        body (WebhookCreateInput):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        ErrorResponse | ErrorResponse | ValidationErrorResponse | WebhookCreatedResponse
    """

    return (
        await asyncio_detailed(
            client=client,
            body=body,
        )
    ).parsed
