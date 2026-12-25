from http import HTTPStatus
from typing import Any
from uuid import UUID

import httpx2

from ... import errors
from ...client import AuthenticatedClient, Client
from ...models.error_response import ErrorResponse
from ...models.validation_error_response import ValidationErrorResponse
from ...models.workspace_webhook_signing_secret_rotated_response import WorkspaceWebhookSigningSecretRotatedResponse
from ...types import UNSET, Response, Unset


def _get_kwargs(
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
        "url": "/v1/webhooks/signing-secret/rotate",
        "params": params,
    }

    return _kwargs


def _parse_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse | None:
    if response.status_code == 200:
        response_200 = WorkspaceWebhookSigningSecretRotatedResponse.from_dict(response.json())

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
) -> Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse]:
    return Response(
        status_code=HTTPStatus(response.status_code),
        content=response.content,
        headers=response.headers,
        parsed=_parse_response(client=client, response=response),
    )


def sync_detailed(
    *,
    client: AuthenticatedClient | Client,
    workspace_id: UUID | Unset = UNSET,
) -> Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse]:
    """Initialize or rotate the workspace callbackUrl signing secret

     Generates a new workspace-scoped signing secret (`whsec_...`) used to
    sign per-run `callbackUrl` deliveries. Returns the new secret once.
    When a secret already existed, it remains valid in `lusor-signature`
    for a 24-hour overlap window (`previousSecretExpiresAt`).

    Args:
        workspace_id (UUID | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse]
    """

    kwargs = _get_kwargs(
        workspace_id=workspace_id,
    )

    response = client.get_httpx_client().request(
        **kwargs,
    )

    return _build_response(client=client, response=response)


def sync(
    *,
    client: AuthenticatedClient | Client,
    workspace_id: UUID | Unset = UNSET,
) -> ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse | None:
    """Initialize or rotate the workspace callbackUrl signing secret

     Generates a new workspace-scoped signing secret (`whsec_...`) used to
    sign per-run `callbackUrl` deliveries. Returns the new secret once.
    When a secret already existed, it remains valid in `lusor-signature`
    for a 24-hour overlap window (`previousSecretExpiresAt`).

    Args:
        workspace_id (UUID | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse
    """

    return sync_detailed(
        client=client,
        workspace_id=workspace_id,
    ).parsed


async def asyncio_detailed(
    *,
    client: AuthenticatedClient | Client,
    workspace_id: UUID | Unset = UNSET,
) -> Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse]:
    """Initialize or rotate the workspace callbackUrl signing secret

     Generates a new workspace-scoped signing secret (`whsec_...`) used to
    sign per-run `callbackUrl` deliveries. Returns the new secret once.
    When a secret already existed, it remains valid in `lusor-signature`
    for a 24-hour overlap window (`previousSecretExpiresAt`).

    Args:
        workspace_id (UUID | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse]
    """

    kwargs = _get_kwargs(
        workspace_id=workspace_id,
    )

    response = await client.get_async_httpx_client().request(**kwargs)

    return _build_response(client=client, response=response)


async def asyncio(
    *,
    client: AuthenticatedClient | Client,
    workspace_id: UUID | Unset = UNSET,
) -> ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse | None:
    """Initialize or rotate the workspace callbackUrl signing secret

     Generates a new workspace-scoped signing secret (`whsec_...`) used to
    sign per-run `callbackUrl` deliveries. Returns the new secret once.
    When a secret already existed, it remains valid in `lusor-signature`
    for a 24-hour overlap window (`previousSecretExpiresAt`).

    Args:
        workspace_id (UUID | Unset):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        ErrorResponse | ErrorResponse | ValidationErrorResponse | WorkspaceWebhookSigningSecretRotatedResponse
    """

    return (
        await asyncio_detailed(
            client=client,
            workspace_id=workspace_id,
        )
    ).parsed
