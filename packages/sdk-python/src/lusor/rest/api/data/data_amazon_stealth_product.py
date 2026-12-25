from http import HTTPStatus
from typing import Any

import httpx2

from ... import errors
from ...client import AuthenticatedClient, Client
from ...models.busy import Busy
from ...models.data_amazon_product_response import DataAmazonProductResponse
from ...models.data_amazon_stealth_product_input import DataAmazonStealthProductInput
from ...models.error_response import ErrorResponse
from ...types import UNSET, Response, Unset


def _get_kwargs(
    *,
    body: DataAmazonStealthProductInput,
    idempotency_key: str | Unset = UNSET,
) -> dict[str, Any]:
    headers: dict[str, Any] = {}
    if not isinstance(idempotency_key, Unset):
        headers["Idempotency-Key"] = idempotency_key

    _kwargs: dict[str, Any] = {
        "method": "post",
        "url": "/v1/data/amazon/stealth-product",
    }

    _kwargs["json"] = body.to_dict()

    headers["Content-Type"] = "application/json"

    _kwargs["headers"] = headers
    return _kwargs


def _parse_response(
    *, client: AuthenticatedClient | Client, response: httpx2.Response
) -> Busy | DataAmazonProductResponse | ErrorResponse | None:
    if response.status_code == 200:
        response_200 = DataAmazonProductResponse.from_dict(response.json())

        return response_200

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

    if response.status_code == 409:
        response_409 = ErrorResponse.from_dict(response.json())

        return response_409

    if response.status_code == 422:
        response_422 = ErrorResponse.from_dict(response.json())

        return response_422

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
) -> Response[Busy | DataAmazonProductResponse | ErrorResponse]:
    return Response(
        status_code=HTTPStatus(response.status_code),
        content=response.content,
        headers=response.headers,
        parsed=_parse_response(client=client, response=response),
    )


def sync_detailed(
    *,
    client: AuthenticatedClient | Client,
    body: DataAmazonStealthProductInput,
    idempotency_key: str | Unset = UNSET,
) -> Response[Busy | DataAmazonProductResponse | ErrorResponse]:
    """Get Amazon product details via stealth browser

     Fetches public Amazon product details (title, price, rating,
    availability, features, breadcrumbs) by ASIN or product URL through a
    stealth mobile browser session (Cloud iPhone Safari by default with
    automatic Cloud Android overflow, or set `platform` to `ios` or
    `android`). Use when `POST /v1/data/amazon/product` returns `503
    tier2_required` or when mobile browser rendering is required.
    Synchronous (no phone held). Costs 5 credits per answered call.
    Definitive refusals and upstream failures (`400`, `401`, `402`, `403`,
    `404`, `429`, `503`) charge 0 credits. On `500 db_error` or a dropped
    connection, settlement outcome is unknown because the debit may have
    committed; retry with the same `Idempotency-Key` to replay any committed
    response without double-charging.

    Args:
        idempotency_key (str | Unset):
        body (DataAmazonStealthProductInput):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[Busy | DataAmazonProductResponse | ErrorResponse]
    """

    kwargs = _get_kwargs(
        body=body,
        idempotency_key=idempotency_key,
    )

    response = client.get_httpx_client().request(
        **kwargs,
    )

    return _build_response(client=client, response=response)


def sync(
    *,
    client: AuthenticatedClient | Client,
    body: DataAmazonStealthProductInput,
    idempotency_key: str | Unset = UNSET,
) -> Busy | DataAmazonProductResponse | ErrorResponse | None:
    """Get Amazon product details via stealth browser

     Fetches public Amazon product details (title, price, rating,
    availability, features, breadcrumbs) by ASIN or product URL through a
    stealth mobile browser session (Cloud iPhone Safari by default with
    automatic Cloud Android overflow, or set `platform` to `ios` or
    `android`). Use when `POST /v1/data/amazon/product` returns `503
    tier2_required` or when mobile browser rendering is required.
    Synchronous (no phone held). Costs 5 credits per answered call.
    Definitive refusals and upstream failures (`400`, `401`, `402`, `403`,
    `404`, `429`, `503`) charge 0 credits. On `500 db_error` or a dropped
    connection, settlement outcome is unknown because the debit may have
    committed; retry with the same `Idempotency-Key` to replay any committed
    response without double-charging.

    Args:
        idempotency_key (str | Unset):
        body (DataAmazonStealthProductInput):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Busy | DataAmazonProductResponse | ErrorResponse
    """

    return sync_detailed(
        client=client,
        body=body,
        idempotency_key=idempotency_key,
    ).parsed


async def asyncio_detailed(
    *,
    client: AuthenticatedClient | Client,
    body: DataAmazonStealthProductInput,
    idempotency_key: str | Unset = UNSET,
) -> Response[Busy | DataAmazonProductResponse | ErrorResponse]:
    """Get Amazon product details via stealth browser

     Fetches public Amazon product details (title, price, rating,
    availability, features, breadcrumbs) by ASIN or product URL through a
    stealth mobile browser session (Cloud iPhone Safari by default with
    automatic Cloud Android overflow, or set `platform` to `ios` or
    `android`). Use when `POST /v1/data/amazon/product` returns `503
    tier2_required` or when mobile browser rendering is required.
    Synchronous (no phone held). Costs 5 credits per answered call.
    Definitive refusals and upstream failures (`400`, `401`, `402`, `403`,
    `404`, `429`, `503`) charge 0 credits. On `500 db_error` or a dropped
    connection, settlement outcome is unknown because the debit may have
    committed; retry with the same `Idempotency-Key` to replay any committed
    response without double-charging.

    Args:
        idempotency_key (str | Unset):
        body (DataAmazonStealthProductInput):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Response[Busy | DataAmazonProductResponse | ErrorResponse]
    """

    kwargs = _get_kwargs(
        body=body,
        idempotency_key=idempotency_key,
    )

    response = await client.get_async_httpx_client().request(**kwargs)

    return _build_response(client=client, response=response)


async def asyncio(
    *,
    client: AuthenticatedClient | Client,
    body: DataAmazonStealthProductInput,
    idempotency_key: str | Unset = UNSET,
) -> Busy | DataAmazonProductResponse | ErrorResponse | None:
    """Get Amazon product details via stealth browser

     Fetches public Amazon product details (title, price, rating,
    availability, features, breadcrumbs) by ASIN or product URL through a
    stealth mobile browser session (Cloud iPhone Safari by default with
    automatic Cloud Android overflow, or set `platform` to `ios` or
    `android`). Use when `POST /v1/data/amazon/product` returns `503
    tier2_required` or when mobile browser rendering is required.
    Synchronous (no phone held). Costs 5 credits per answered call.
    Definitive refusals and upstream failures (`400`, `401`, `402`, `403`,
    `404`, `429`, `503`) charge 0 credits. On `500 db_error` or a dropped
    connection, settlement outcome is unknown because the debit may have
    committed; retry with the same `Idempotency-Key` to replay any committed
    response without double-charging.

    Args:
        idempotency_key (str | Unset):
        body (DataAmazonStealthProductInput):

    Raises:
        errors.UnexpectedStatus: If the server returns an undocumented status code and Client.raise_on_unexpected_status is True.
        httpx2.TimeoutException: If the request takes longer than Client.timeout.

    Returns:
        Busy | DataAmazonProductResponse | ErrorResponse
    """

    return (
        await asyncio_detailed(
            client=client,
            body=body,
            idempotency_key=idempotency_key,
        )
    ).parsed
