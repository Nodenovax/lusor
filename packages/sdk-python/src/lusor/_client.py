import re
import time
from collections.abc import Callable, Mapping
from http import HTTPStatus
from typing import Any, Literal, Protocol, TypedDict, TypeVar, Unpack, cast, overload
from uuid import UUID

import httpx2

from ._errors import LusorApiError, LusorError, LusorTimeoutError
from ._events import EventStream, _decode
from ._surface import Device, Session, _Resources
from .rest import AuthenticatedClient
from .rest.api.agent import get_agent_task, start_agent_task
from .rest.api.crawl import get_crawl, get_crawl_errors, start_crawl
from .rest.api.interact import (
    get_interact,
    start_interact,
    start_interact_from_address,
    stop_interaction,
)
from .rest.api.map_ import read_app_map
from .rest.api.scrape import get_scrape, start_scrape
from .rest.client import _key_error
from .rest.models import (
    AgentDeviceError,
    AgentTaskInput,
    AgentTaskInputSchema,
    AgentTaskStarted,
    AgentTaskStatus,
    AgentTurnDispatchResponse,
    Busy,
    CrawlErrors,
    CrawlScrapeOptions,
    CrawlTaskInput,
    CrawlTaskInputResume,
    CrawlTaskStarted,
    CrawlTaskStatus,
    ErrorResponse,
    InteractInput,
    InteractStarted,
    InteractStartInput,
    InteractStatus,
    InteractStopped,
    InteractTaskStarted,
    ListDevicesResponse200,
    ListSessionsResponse200,
    ListWorkspaceDevicesResponse200,
    MapInput,
    MapResult,
    PageReadMode,
    ReadMode,
    ScrapeMetadata,
    ScrapeTaskInput,
    ScrapeTaskStarted,
    ScrapeTaskStatus,
    ValidationErrorResponse,
)
from .rest.types import UNSET, Response, Unset

DEFAULT_BASE_URL = "https://api.lusor.ai"

AGENT_ENDS = frozenset({"completed", "failed", "cancelled", "awaiting_human"})
SCRAPE_ENDS = frozenset({"completed", "failed", "cancelled"})
ADDRESS = re.compile(r"^[a-z][a-z0-9+.-]*://", re.IGNORECASE)

READ_RETRY_STATUSES = frozenset({408, 429, 502, 503, 504})
READ_ATTEMPTS = 3
_DEADLINE = "lusor.deadline"
STREAM_READ_TIMEOUT = 120.0

_T = TypeVar("_T")
_Result_co = TypeVar("_Result_co", covariant=True)
_Status = TypeVar(
    "_Status",
    bound=AgentTaskStatus | ScrapeTaskStatus | CrawlTaskStatus | InteractStatus,
)
_ErrorBody = AgentDeviceError | Busy | ErrorResponse | ValidationErrorResponse


class _Response(Protocol[_Result_co]):
    @property
    def parsed(self) -> _Result_co | _ErrorBody | None: ...


class _InteractOptions(TypedDict, total=False):
    formats: list[str | dict[str, Any]] | None
    halt_on_interruption: bool | None
    fresh_launch: bool | None
    read: Literal["screen", "tree", "hybrid"] | None
    app: str | None
    max_screens: int | None
    device: str | None
    workspace_id: str | UUID | None
    expires_in: int | None
    idempotency_key: str | None
    poll_interval: float
    timeout: float


def _unset(value: _T | None) -> _T | Unset:
    return UNSET if value is None else value


def _uuid(value: str | UUID | None) -> UUID | Unset:
    return UNSET if value is None else UUID(str(value))


class Lusor(_Resources):
    """The Lusor API.

    App data is flat: `scrape`, `crawl`, `map`, `interact` and `agent`. `map` answers at once; each of the others has a
    `start_*` call that returns at once and a `get_*_status` call. `device(id)` is one phone and `session(id)` one run,
    each with every call on it. Saved records are resources: `lusor.agents.list()`, `lusor.routines.create(...)`.

    The API key is sent on each request and kept nowhere else: no repr, pickle or copy of the client or its handles
    contains it, and no error carries it. Pickling a client raises `TypeError`.

    `timeout` bounds each HTTP request, in seconds. Without it a request gets 60 seconds, and `set_internet_location`
    90, because the API can wait up to 60 seconds for the phone's new exit. The waiting methods take their own `timeout`
    for the whole wait. An event stream waits up to 120 seconds for its next byte instead.
    """

    def __init__(
        self, api_key: str, *, base_url: str | None = None, timeout: float | None = None
    ) -> None:
        if (refused := _key_error(api_key)) is not None:
            del api_key
            raise refused
        if not api_key:
            raise LusorError(
                "Pass api_key: an API key from the Lusor dashboard, Settings › API Keys."
            )
        self._timeout_set = timeout is not None
        self._request_timeout = 60.0 if timeout is None else timeout
        self._rest = AuthenticatedClient(
            base_url=base_url or DEFAULT_BASE_URL,
            token=api_key,
            timeout=httpx2.Timeout(self._request_timeout),
            follow_redirects=False,
            httpx_args={"event_hooks": {"response": [_refuse]}},
        )
        self._lusor = self
        self._workspace_id: UUID | None = None
        self._attach_resources()

    def device(self, id: str, *, workspace_id: str | UUID | None = None) -> Device:
        """One phone. Without `workspace_id`, the first call reads the API key's workspace."""
        return Device(self, id, workspace_id=workspace_id)

    def session(self, id: str) -> Session:
        """One run. An agent, scrape, crawl or interact task's id is its session id."""
        return Session(self, id)

    def start_agent(
        self,
        prompt: str,
        *,
        schema: dict[str, Any] | None = None,
        device: str | None = None,
        max_credits: int | None = None,
        read: Literal["screen", "tree", "hybrid"] | None = None,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
        callback_url: str | None = None,
        idempotency_key: str | None = None,
    ) -> AgentTaskStarted:
        """Start a task on a phone and return its id at once. Read it with `get_agent_status`."""
        body = AgentTaskInput(
            prompt=prompt,
            schema=UNSET if schema is None else AgentTaskInputSchema.from_dict(schema),
            device=_unset(device),
            max_credits=_unset(max_credits),
            read=UNSET if read is None else ReadMode(read),
            workspace_id=_uuid(workspace_id),
            expires_in=_unset(expires_in),
            callback_url=_unset(callback_url),
        )
        return self._send(
            lambda: start_agent_task.sync_detailed(
                client=self._rest, body=body, idempotency_key=_unset(idempotency_key)
            ),
        )

    def get_agent_status(
        self, id: str, *, workspace_id: str | UUID | None = None
    ) -> AgentTaskStatus:
        """Read a task's status and, once it ended, its `data`."""
        return self._read(
            lambda rest: get_agent_task.sync_detailed(
                id, client=rest, workspace_id=_uuid(workspace_id)
            ),
        )

    def agent(
        self,
        prompt: str,
        *,
        schema: dict[str, Any] | None = None,
        device: str | None = None,
        max_credits: int | None = None,
        read: Literal["screen", "tree", "hybrid"] | None = None,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
        callback_url: str | None = None,
        idempotency_key: str | None = None,
        poll_interval: float = 2,
        timeout: float = 900,
    ) -> AgentTaskStatus:
        """Start a task and wait until it stops: `completed`, `failed`, `cancelled` or `awaiting_human`.

        Returns the task's status whichever way it ended; check `status` and `error`. Raises `LusorTimeoutError` when
        `timeout` seconds pass first (0 waits for as long as the task runs); the task keeps running on the phone.
        """
        started = self.start_agent(
            prompt,
            schema=schema,
            device=device,
            max_credits=max_credits,
            read=read,
            workspace_id=workspace_id,
            expires_in=expires_in,
            callback_url=callback_url,
            idempotency_key=idempotency_key,
        )
        return self._wait(
            lambda rest: get_agent_task.sync_detailed(
                started.id, client=rest, workspace_id=_uuid(workspace_id)
            ),
            started.id,
            AGENT_ENDS,
            "get_agent_status",
            poll_interval,
            timeout,
        )

    def start_scrape(
        self,
        url: str,
        *,
        formats: list[str | dict[str, Any]] | None = None,
        max_screens: int | None = None,
        app: str | None = None,
        fresh_launch: bool | None = None,
        read: Literal["screen", "hybrid"] | None = None,
        device: str | None = None,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
        callback_url: str | None = None,
        idempotency_key: str | None = None,
    ) -> ScrapeTaskStarted:
        """Start reading the page at an `app://` address and return the task's id at once."""
        body = ScrapeTaskInput(
            url=url,
            formats=UNSET
            if formats is None
            else ScrapeTaskInput.from_dict({"url": url, "formats": formats}).formats,
            max_screens=_unset(max_screens),
            app=_unset(app),
            fresh_launch=_unset(fresh_launch),
            read=UNSET if read is None else PageReadMode(read),
            device=_unset(device),
            workspace_id=_uuid(workspace_id),
            expires_in=_unset(expires_in),
            callback_url=_unset(callback_url),
        )
        return self._send(
            lambda: start_scrape.sync_detailed(
                client=self._rest, body=body, idempotency_key=_unset(idempotency_key)
            ),
        )

    def get_scrape_status(
        self, id: str, *, workspace_id: str | UUID | None = None
    ) -> ScrapeTaskStatus:
        """Read a scrape's status and, once it completed, its document."""
        return self._read(
            lambda rest: get_scrape.sync_detailed(
                id, client=rest, workspace_id=_uuid(workspace_id)
            ),
        )

    def scrape(
        self,
        url: str,
        *,
        formats: list[str | dict[str, Any]] | None = None,
        max_screens: int | None = None,
        app: str | None = None,
        fresh_launch: bool | None = None,
        read: Literal["screen", "hybrid"] | None = None,
        device: str | None = None,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
        callback_url: str | None = None,
        idempotency_key: str | None = None,
        poll_interval: float = 2,
        timeout: float = 900,
    ) -> ScrapeTaskStatus:
        """Read the page at an `app://` address and return its document: `markdown`, `json`, `screenshot`, `metadata`.

        Raises `LusorError` with the task's own reason when it failed or was cancelled (for a path the screen does not
        match, the step it stopped at), and `LusorTimeoutError` when `timeout` seconds pass first.
        """
        started = self.start_scrape(
            url,
            formats=formats,
            max_screens=max_screens,
            app=app,
            fresh_launch=fresh_launch,
            read=read,
            device=device,
            workspace_id=workspace_id,
            expires_in=expires_in,
            callback_url=callback_url,
            idempotency_key=idempotency_key,
        )
        return self._scrape_document(started.id, workspace_id, poll_interval, timeout)

    def _scrape_document(
        self,
        id: str,
        workspace_id: str | UUID | None,
        poll_interval: float,
        timeout: float,
    ) -> ScrapeTaskStatus:
        doc = self._wait(
            lambda rest: get_scrape.sync_detailed(
                id, client=rest, workspace_id=_uuid(workspace_id)
            ),
            id,
            SCRAPE_ENDS,
            "get_scrape_status",
            poll_interval,
            timeout,
        )
        if doc.status != "completed":
            raise LusorError(doc.error or f"Scrape {id} ended {doc.status}.")
        if not isinstance(doc.metadata, ScrapeMetadata):
            raise LusorError(f"Scrape {id} completed without a document.")
        return doc

    def map(
        self,
        url: str,
        *,
        search: str | None = None,
        limit: int | None = None,
        device: str | None = None,
        workspace_id: str | UUID | None = None,
        idempotency_key: str | None = None,
    ) -> MapResult:
        """List an app's known screens as `app://` addresses. Answers at once; never walks a phone."""
        body = MapInput(
            url=url,
            search=_unset(search),
            limit=_unset(limit),
            device=_unset(device),
            workspace_id=_uuid(workspace_id),
        )
        return self._send(
            lambda: read_app_map.sync_detailed(
                client=self._rest, body=body, idempotency_key=_unset(idempotency_key)
            ),
        )

    def start_crawl(
        self,
        url: str,
        *,
        limit: int | None = None,
        max_discovery_depth: int | None = None,
        halt_on_interruption: bool | None = None,
        fresh_launch: bool | None = None,
        include_paths: list[str] | None = None,
        exclude_paths: list[str] | None = None,
        continue_from: str | None = None,
        resume: Literal["continue", "startOver", "goto"] | None = None,
        scrape_options: dict[str, Any] | None = None,
        read: Literal["screen", "hybrid"] | None = None,
        device: str | None = None,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
        callback_url: str | None = None,
        idempotency_key: str | None = None,
    ) -> CrawlTaskStarted:
        """Start a crawl at an `app://` address and return its id at once. Read it with `get_crawl_status`."""
        body = CrawlTaskInput(
            url=url,
            limit=_unset(limit),
            max_discovery_depth=_unset(max_discovery_depth),
            halt_on_interruption=_unset(halt_on_interruption),
            fresh_launch=_unset(fresh_launch),
            include_paths=_unset(include_paths),
            exclude_paths=_unset(exclude_paths),
            continue_from=_unset(continue_from),
            resume=UNSET if resume is None else CrawlTaskInputResume(resume),
            scrape_options=UNSET
            if scrape_options is None
            else CrawlScrapeOptions.from_dict(scrape_options),
            read=UNSET if read is None else PageReadMode(read),
            device=_unset(device),
            workspace_id=_uuid(workspace_id),
            expires_in=_unset(expires_in),
            callback_url=_unset(callback_url),
        )
        return self._send(
            lambda: start_crawl.sync_detailed(
                client=self._rest, body=body, idempotency_key=_unset(idempotency_key)
            )
        )

    def get_crawl_status(
        self,
        id: str,
        *,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
    ) -> CrawlTaskStatus:
        """Read a crawl's status and the pages it has read so far."""
        return self._read(
            lambda rest: get_crawl.sync_detailed(
                id,
                client=rest,
                workspace_id=_uuid(workspace_id),
                expires_in=_unset(expires_in),
            )
        )

    def get_crawl_errors(
        self, id: str, *, workspace_id: str | UUID | None = None
    ) -> CrawlErrors:
        """Read the pages a crawl could not read, and why."""
        return self._read(
            lambda rest: get_crawl_errors.sync_detailed(
                id, client=rest, workspace_id=_uuid(workspace_id)
            )
        )

    def crawl(
        self,
        url: str,
        *,
        limit: int | None = None,
        max_discovery_depth: int | None = None,
        halt_on_interruption: bool | None = None,
        fresh_launch: bool | None = None,
        include_paths: list[str] | None = None,
        exclude_paths: list[str] | None = None,
        continue_from: str | None = None,
        resume: Literal["continue", "startOver", "goto"] | None = None,
        scrape_options: dict[str, Any] | None = None,
        read: Literal["screen", "hybrid"] | None = None,
        device: str | None = None,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
        callback_url: str | None = None,
        idempotency_key: str | None = None,
        poll_interval: float = 5,
        timeout: float = 3600,
    ) -> CrawlTaskStatus:
        """Start a crawl and wait until it ends. A failed or cancelled crawl is returned with its `error`, not raised.

        Raises `LusorTimeoutError` when `timeout` seconds pass first (0 waits for as long as the crawl runs).
        """
        started = self.start_crawl(
            url,
            limit=limit,
            max_discovery_depth=max_discovery_depth,
            halt_on_interruption=halt_on_interruption,
            fresh_launch=fresh_launch,
            include_paths=include_paths,
            exclude_paths=exclude_paths,
            continue_from=continue_from,
            resume=resume,
            scrape_options=scrape_options,
            read=read,
            device=device,
            workspace_id=workspace_id,
            expires_in=expires_in,
            callback_url=callback_url,
            idempotency_key=idempotency_key,
        )
        return self._wait(
            lambda rest: get_crawl.sync_detailed(
                started.id, client=rest, workspace_id=_uuid(workspace_id)
            ),
            started.id,
            SCRAPE_ENDS,
            "get_crawl_status",
            poll_interval,
            timeout,
        )

    def start_interact(
        self,
        target: str | None = None,
        *,
        prompt: str | None = None,
        code: str | None = None,
        direct: dict[str, Any] | list[dict[str, Any]] | None = None,
        formats: list[str | dict[str, Any]] | None = None,
        halt_on_interruption: bool | None = None,
        fresh_launch: bool | None = None,
        read: Literal["screen", "tree", "hybrid"] | None = None,
        app: str | None = None,
        max_screens: int | None = None,
        device: str | None = None,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
        idempotency_key: str | None = None,
    ) -> InteractTaskStarted | InteractStarted:
        """Start one turn and return at once: on a new task that opens `target` first when it is an address
        (`app://amazon`), else on the task whose id `target` is. Send one of `prompt`, `code` and `direct`. Without
        `target`, `direct` starts a new task on the screen the phone `device` shows. An address with none of them
        starts a scrape: read it with `get_scrape_status`."""
        sent = [turn for turn in (prompt, code, direct) if turn is not None]
        if len(sent) > 1:
            raise LusorError("Pass one of prompt, code or direct to interact.")
        if target is None and direct is None:
            raise LusorError(
                "Pass an address or a task id, or direct actions to run on the phone's screen."
            )
        address = target is not None and ADDRESS.match(target) is not None
        if not sent and not address:
            raise LusorError(
                f"Pass prompt, code or direct to continue task {target!r}. Only an address is read without one."
            )
        if fresh_launch is not None and not address:
            raise LusorError(
                "fresh_launch opens an address from scratch: pass it with an address."
            )
        fields = {
            "prompt": prompt,
            "code": code,
            "formats": formats,
            "haltOnInterruption": halt_on_interruption,
            "freshLaunch": fresh_launch,
        }
        wire = {key: value for key, value in fields.items() if value is not None}
        if target is None or address:
            body = InteractStartInput.from_dict(
                wire if target is None else {"url": target, **wire}
            )
            if direct is not None:
                body.additional_properties["direct"] = direct
            body.app, body.max_screens, body.device = (
                _unset(app),
                _unset(max_screens),
                _unset(device),
            )
            body.workspace_id, body.expires_in = _uuid(workspace_id), _unset(expires_in)
            body.read = UNSET if read is None else ReadMode(read)
            return self._send(
                lambda: start_interact_from_address.sync_detailed(
                    client=self._rest,
                    body=body,
                    idempotency_key=_unset(idempotency_key),
                )
            )
        turn = InteractInput.from_dict(wire)
        if direct is not None:
            turn.additional_properties["direct"] = direct
        turn.workspace_id, turn.read = (
            _uuid(workspace_id),
            UNSET if read is None else ReadMode(read),
        )
        return self._send(
            lambda: start_interact.sync_detailed(
                target,
                client=self._rest,
                body=turn,
                idempotency_key=_unset(idempotency_key),
            )
        )

    def get_interact_status(
        self, id: str, *, workspace_id: str | UUID | None = None
    ) -> InteractStatus:
        """Read a turn's status and, once it ended, its result."""
        return self._read(
            lambda rest: get_interact.sync_detailed(
                id, client=rest, workspace_id=_uuid(workspace_id)
            )
        )

    def stop_interaction(
        self, id: str, *, workspace_id: str | UUID | None = None
    ) -> InteractStopped:
        """End an interact task and free its phone."""
        return self._send(
            lambda: stop_interaction.sync_detailed(
                id, client=self._rest, workspace_id=_uuid(workspace_id)
            )
        )

    @overload
    def interact(
        self,
        target: str,
        *,
        prompt: None = None,
        code: None = None,
        direct: None = None,
        **options: Unpack[_InteractOptions],
    ) -> ScrapeTaskStatus: ...

    @overload
    def interact(
        self, target: str, *, prompt: str, **options: Unpack[_InteractOptions]
    ) -> tuple[str, InteractStatus]: ...

    @overload
    def interact(
        self, target: str, *, code: str, **options: Unpack[_InteractOptions]
    ) -> tuple[str, InteractStatus]: ...

    @overload
    def interact(
        self,
        target: str | None = None,
        *,
        direct: dict[str, Any] | list[dict[str, Any]],
        **options: Unpack[_InteractOptions],
    ) -> tuple[str, InteractStatus]: ...

    @overload
    def interact(
        self,
        target: str | None = None,
        *,
        prompt: str | None = None,
        code: str | None = None,
        direct: dict[str, Any] | list[dict[str, Any]] | None = None,
        **options: Unpack[_InteractOptions],
    ) -> tuple[str, InteractStatus] | ScrapeTaskStatus: ...

    def interact(
        self,
        target: str | None = None,
        *,
        prompt: str | None = None,
        code: str | None = None,
        direct: dict[str, Any] | list[dict[str, Any]] | None = None,
        formats: list[str | dict[str, Any]] | None = None,
        halt_on_interruption: bool | None = None,
        fresh_launch: bool | None = None,
        read: Literal["screen", "tree", "hybrid"] | None = None,
        app: str | None = None,
        max_screens: int | None = None,
        device: str | None = None,
        workspace_id: str | UUID | None = None,
        expires_in: int | None = None,
        idempotency_key: str | None = None,
        poll_interval: float = 2,
        timeout: float = 900,
    ) -> tuple[str, InteractStatus] | ScrapeTaskStatus:
        """Send one turn and wait for its result. Returns the task's id, for the next turn or `stop_interaction`,
        and the turn's status: `completed`, `failed`, `cancelled` or `awaiting_human`.

        `direct` runs one action (`{"type": "tap", "x": 200, "y": 640}`) or a list of them, in order, with no model
        and no script. Without `target` it starts a new task on the screen the phone `device` shows. `prompt`, `code`
        and `direct` turns mix on one task.

        An address with none of `prompt`, `code` and `direct` is a scrape: it returns the scrape's document, as
        `scrape` does.
        """
        started = self.start_interact(
            target,
            prompt=prompt,
            code=code,
            direct=direct,
            formats=formats,
            halt_on_interruption=halt_on_interruption,
            fresh_launch=fresh_launch,
            read=read,
            app=app,
            max_screens=max_screens,
            device=device,
            workspace_id=workspace_id,
            expires_in=expires_in,
            idempotency_key=idempotency_key,
        )
        if prompt is None and code is None and direct is None:
            return self._scrape_document(
                started.id, workspace_id, poll_interval, timeout
            )
        status = self._wait(
            lambda rest: get_interact.sync_detailed(
                started.id, client=rest, workspace_id=_uuid(workspace_id)
            ),
            started.id,
            AGENT_ENDS,
            "get_interact_status",
            poll_interval,
            timeout,
        )
        return started.id, status

    def _call(
        self,
        request: Callable[..., _Response[_T]],
        read: bool,
        default_timeout: float | None = None,
        /,
        **params: object,
    ) -> _T:
        if read:
            return self._read(lambda rest: request(client=rest, **params))
        if default_timeout is None or self._timeout_set:
            return self._send(lambda: request(client=self._rest, **params))
        with self._rest.with_timeout(httpx2.Timeout(default_timeout)) as rest:
            return self._send(lambda: request(client=rest, **params))

    def _stream(self, request: dict[str, Any]) -> EventStream:
        client = self._rest.get_httpx_client()
        timeout = httpx2.Timeout(self._request_timeout, read=STREAM_READ_TIMEOUT)

        def open_stream() -> Response[EventStream]:
            response = client.send(
                client.build_request(**request, timeout=timeout), stream=True
            )
            try:
                status = HTTPStatus(response.status_code)
            except ValueError:
                response.close()
                raise
            return Response(
                status_code=status,
                content=b"",
                headers=response.headers,
                parsed=EventStream(response),
            )

        return self._send(open_stream)

    def _as_devices(
        self,
        page: ListDevicesResponse200 | ListWorkspaceDevicesResponse200,
        workspace_id: UUID | Unset,
    ) -> list[Device]:
        workspace = None if isinstance(workspace_id, Unset) else workspace_id
        return [
            Device(self, row.id, workspace_id=workspace, info=row) for row in page.data
        ]

    def _as_sessions(self, page: ListSessionsResponse200) -> list[Session]:
        return [Session(self, row.id, info=row) for row in page.data]

    def _as_turn_session(self, turn: AgentTurnDispatchResponse) -> Session:
        return Session(self, turn.data.session_id, info=turn.data)

    def _key_workspace(
        self,
        deadline: float | None = None,
        timed_out: Callable[[], LusorTimeoutError] = LusorTimeoutError,
    ) -> UUID:
        """The API key's workspace, read once from `GET /v1/me`, for a device handle made without one."""
        if self._workspace_id is None:
            response = (
                self._send(lambda: _me(self._rest))
                if deadline is None
                else self._read(lambda rest: _me(rest, deadline), deadline, timed_out)
            )
            workspace = (
                response.get("data", {}).get("workspaceId")
                if isinstance(response, dict)
                else None
            )
            if not workspace:
                raise LusorError(
                    "device() needs an API key that belongs to one workspace, and GET /v1/me named none."
                )
            self._workspace_id = UUID(workspace)
        return self._workspace_id

    def _send(self, request: Callable[[], _Response[_T]]) -> _T:
        try:
            # INVARIANT: _refuse intercepts error statuses before the generated parser runs.
            return cast(_T, request().parsed)
        except _Refused as refused:
            failure: LusorError = _api_error(refused.response)
        except httpx2.TimeoutException as error:
            failure = LusorTimeoutError(f"The request timed out: {error}")
        except httpx2.LocalProtocolError:
            failure = LusorError(
                "The request could not be sent: HTTP refused it as written, for example a header with a line break."
            )
        except httpx2.HTTPError as error:
            failure = LusorError(f"The request failed: {error}")
        except (AttributeError, KeyError, TypeError, ValueError) as error:
            failure = LusorError(
                f"The API answered a body this SDK cannot read: {error!r}"
            )
        # INVARIANT: Raise outside the handler so transport headers cannot escape through __context__.
        raise failure from None

    def _read(
        self,
        read: Callable[[AuthenticatedClient], _Response[_T]],
        deadline: float | None = None,
        timed_out: Callable[[], LusorTimeoutError] = LusorTimeoutError,
        attempts: int = READ_ATTEMPTS,
    ) -> _T:
        attempt = 0
        while True:
            remaining = None if deadline is None else deadline - time.monotonic()
            try:
                if remaining is None or remaining >= self._request_timeout:
                    return self._send(lambda: read(self._rest))
                if remaining <= 0:
                    raise timed_out()
                try:
                    with self._rest.with_timeout(httpx2.Timeout(remaining)) as rest:
                        return self._send(lambda: read(rest))
                except LusorTimeoutError as error:
                    raise timed_out() from error
            except LusorApiError as error:
                attempt += 1
                if error.status_code not in READ_RETRY_STATUSES or attempt == attempts:
                    raise
                pause = _retry_after(error.headers) or 2.0 ** (attempt - 1)
                if deadline is not None and time.monotonic() + pause >= deadline:
                    raise timed_out() from error
                time.sleep(pause)

    def _wait(
        self,
        read: Callable[[AuthenticatedClient], _Response[_Status]],
        task_id: str,
        ends: frozenset[str],
        read_with: str,
        poll_interval: float,
        timeout: float,
    ) -> _Status:
        interval = max(poll_interval, 1)
        deadline = time.monotonic() + timeout if timeout > 0 else None
        last: str | None = None

        def timed_out() -> LusorTimeoutError:
            return LusorTimeoutError(
                f"Stopped waiting for task {task_id} after {timeout}s"
                + ("" if last is None else f" (last status: {last})")
                + f". The task keeps running on the phone; read it with {read_with}({task_id!r})."
            )

        while True:
            status = self._read(read, deadline, timed_out)
            if status.status in ends:
                return status
            last = str(status.status)
            if deadline is not None and time.monotonic() + interval > deadline:
                raise timed_out()
            time.sleep(interval)


class _Refused(Exception):
    def __init__(self, response: httpx2.Response) -> None:
        self.response = response


def _refuse(response: httpx2.Response) -> None:
    """Every error status, whatever its body (the API's JSON, an edge's HTML page, plain text or nothing), becomes a
    `LusorApiError` before the generated code tries to read it."""
    if not response.is_success:
        raise _Refused(_read_by(response, response.request.extensions.get(_DEADLINE)))


def _read_by(response: httpx2.Response, deadline: float | None) -> httpx2.Response:
    if deadline is None:
        response.read()
        return response
    raw = bytearray()
    for chunk in response.iter_raw():
        if time.monotonic() >= deadline:
            raise httpx2.ReadTimeout(
                "The response was still arriving at the deadline.",
                request=response.request,
            )
        raw += chunk
    return httpx2.Response(
        response.status_code,
        headers=response.headers,
        content=bytes(raw),
        request=response.request,
    )


def _api_error(response: httpx2.Response) -> LusorApiError:
    text = response.text
    body = _decode(text)
    fields = body if isinstance(body, dict) else {}
    return LusorApiError(
        response.status_code,
        fields.get("error"),
        fields.get("message") or text[:500] or response.reason_phrase,
        body,
        response.headers,
    )


def _me(rest: AuthenticatedClient, deadline: float | None = None) -> Response[object]:
    client = rest.get_httpx_client()
    if deadline is None:
        response = client.get("/v1/me")
    else:
        request = client.build_request(
            "GET", "/v1/me", extensions={_DEADLINE: deadline}
        )
        streamed = client.send(request, stream=True)
        try:
            response = _read_by(streamed, deadline)
        finally:
            streamed.close()
    return Response(
        status_code=HTTPStatus(response.status_code),
        content=response.content,
        headers=response.headers,
        parsed=response.json(),
    )


def _retry_after(headers: Mapping[str, str]) -> float | None:
    try:
        return min(max(float(headers.get("retry-after", "")), 0.0), 60.0)
    except ValueError:
        return None
