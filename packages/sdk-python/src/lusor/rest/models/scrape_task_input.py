from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.page_read_mode import PageReadMode
from ..models.scrape_format_type_0 import ScrapeFormatType0
from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.scrape_json_format import ScrapeJsonFormat
    from ..models.scrape_screenshot_format import ScrapeScreenshotFormat


T = TypeVar("T", bound="ScrapeTaskInput")


@_attrs_define
class ScrapeTaskInput:
    """
    Attributes:
        url (str): The screen's address: `app://<app>/<path>`, the host a Lusor app
            name (`settings`) or a raw package / bundle id
            (`com.apple.Preferences`), the path each screen's name in lowercase
            with dashes (`app://settings/general/about`). An `http://` or
            `https://` address is opened in Chrome on an Android phone and the
            page is read like any screen; on an iPhone it is a
            `400 unsupported_address`. `app://clipboard`,
            `app://notifications` and `app://notifications/<app>` read the
            phone itself instead of a screen, as the operation describes. Any
            other address, a deep link included, is a `400 bad_request`.
        app (str | Unset): The app that opens a web address, named as an `app://` host is:
            a Lusor app name (`firefox`, `amazon`) or a raw package id.
            Defaults to Chrome. `{url: "https://www.amazon.com/dp/…", app:
            "amazon"}` opens the link in the Amazon app. An app already in
            front is sent to the Home screen first, and the page is read once
            the app comes back to the front for this link. That proves the
            app took the link, not which page it chose to show: for an app
            other than Chrome there is no address bar to read, so
            `metadata.url` is the address passed.
            An app the phone does not have fails with `app_not_installed`,
            and an app that does not open the link fails without reading
            anything. With an `app://` address the same app is accepted and
            another is a `400 bad_request`.
        formats (list[ScrapeFormatType0 | ScrapeJsonFormat | ScrapeScreenshotFormat] | Unset): What to return. Defaults
            to `["markdown"]`. Supported in this
            step: `markdown`, `screenshot` (or `{type: "screenshot",
            fullPage: true}`), and `{type: "json", schema}`; anything else
            is a `400 unsupported_format`. `app://clipboard` and
            `app://notifications[/<app>]` take only `markdown` and `json`:
            bare `json` returns their fixed object and takes no schema.
            Fields read off a screen take `{type: "json", schema}`.
        fresh_launch (bool | Unset): How the address's app opens. Defaults to `false`: the app opens
            wherever it was left and the open backs out from there (an address
            with no path also moves the first screen to its top). `true`: the
            app is stopped and launched cold,
            so the open starts on its first screen with no backing out and no
            move to the top, then follows the path. When the phone cannot stop
            the app, or the stop fails or is refused, the open backs out as
            with `false`. A web address opens as before.
        max_screens (int | Unset): The most screens to read. After reaching the address, scrape
            scrolls the page to its end and returns all of it; this caps how
            far. Defaults to 10. `1` reads only the screen the address
            reaches. A page that does not scroll is one screen.
        read (PageReadMode | Unset): How a scrape or crawl reads the phone. Without it a scrape or crawl
            reads `hybrid`, the default. With `hybrid`, each page is read from
            the accessibility tree, with the screen picture checking it and
            judging where the page ends, and a crawl's walk reads rows, the
            list's edges and Back from the tree, with the picture checking each
            open and each Back. An app that breaks when its tree is read is read
            and walked on the picture. With `screen` (beta), pages are read and
            lists walked from the screenshot alone: faster and cheaper, but it
            cannot see rows or labels the picture does not show. `tree` is
            refused on these calls with a `400 bad_request`, because the picture
            judges where each page ends.
        device (str | Unset): The id of the phone to run on. Pass it when the workspace has
            more than one phone.
        workspace_id (UUID | Unset): Workspace scope for a credential that can reach several. A
            workspace-bound API key may omit it.
        expires_in (int | Unset): Shortens the viewer link's life, in seconds (it is capped at six
            hours). The run's own end always shortens it further, so this
            only ever makes a link expire sooner. A viewer link is a
            credential: hand out the shortest one that does the job.
        callback_url (str | Unset): Optional HTTPS URL to receive a signed POST webhook when this run
            completes or fails. Must use `https://`, contain no credentials or
            whitespace, and target a public host. Signed with the workspace's
            run webhook signing secret (`lusor-signature` header).
    """

    url: str
    app: str | Unset = UNSET
    formats: list[ScrapeFormatType0 | ScrapeJsonFormat | ScrapeScreenshotFormat] | Unset = UNSET
    fresh_launch: bool | Unset = UNSET
    max_screens: int | Unset = UNSET
    read: PageReadMode | Unset = UNSET
    device: str | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    expires_in: int | Unset = UNSET
    callback_url: str | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        from ..models.scrape_screenshot_format import ScrapeScreenshotFormat  # noqa: PLC0415

        url = self.url

        app = self.app

        formats: list[dict[str, Any] | str] | Unset = UNSET
        if not isinstance(self.formats, Unset):
            formats = []
            for formats_item_data in self.formats:
                formats_item: dict[str, Any] | str
                if isinstance(formats_item_data, ScrapeFormatType0):
                    formats_item = formats_item_data.value
                elif isinstance(formats_item_data, ScrapeScreenshotFormat):
                    formats_item = formats_item_data.to_dict()
                else:
                    formats_item = formats_item_data.to_dict()

                formats.append(formats_item)

        fresh_launch = self.fresh_launch

        max_screens = self.max_screens

        read: str | Unset = UNSET
        if not isinstance(self.read, Unset):
            read = self.read.value

        device = self.device

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        expires_in = self.expires_in

        callback_url = self.callback_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "url": url,
            }
        )
        if app is not UNSET:
            field_dict["app"] = app
        if formats is not UNSET:
            field_dict["formats"] = formats
        if fresh_launch is not UNSET:
            field_dict["freshLaunch"] = fresh_launch
        if max_screens is not UNSET:
            field_dict["maxScreens"] = max_screens
        if read is not UNSET:
            field_dict["read"] = read
        if device is not UNSET:
            field_dict["device"] = device
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id
        if expires_in is not UNSET:
            field_dict["expiresIn"] = expires_in
        if callback_url is not UNSET:
            field_dict["callbackUrl"] = callback_url

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.scrape_json_format import ScrapeJsonFormat  # noqa: PLC0415
        from ..models.scrape_screenshot_format import ScrapeScreenshotFormat  # noqa: PLC0415

        d = dict(src_dict)
        url = d.pop("url")

        app = d.pop("app", UNSET)

        _formats = d.pop("formats", UNSET)
        formats: list[ScrapeFormatType0 | ScrapeJsonFormat | ScrapeScreenshotFormat] | Unset = UNSET
        if _formats is not UNSET:
            formats = []
            for formats_item_data in _formats:

                def _parse_formats_item(data: object) -> ScrapeFormatType0 | ScrapeJsonFormat | ScrapeScreenshotFormat:
                    try:
                        if not isinstance(data, str):
                            raise TypeError()
                        componentsschemas_scrape_format_type_0 = ScrapeFormatType0(data)

                        return componentsschemas_scrape_format_type_0
                    except (TypeError, ValueError, AttributeError, KeyError):
                        pass
                    try:
                        if not isinstance(data, dict):
                            raise TypeError()
                        componentsschemas_scrape_format_type_1 = ScrapeScreenshotFormat.from_dict(data)

                        return componentsschemas_scrape_format_type_1
                    except (TypeError, ValueError, AttributeError, KeyError):
                        pass
                    if not isinstance(data, dict):
                        raise TypeError()
                    componentsschemas_scrape_format_type_2 = ScrapeJsonFormat.from_dict(data)

                    return componentsschemas_scrape_format_type_2

                formats_item = _parse_formats_item(formats_item_data)

                formats.append(formats_item)

        fresh_launch = d.pop("freshLaunch", UNSET)

        max_screens = d.pop("maxScreens", UNSET)

        _read = d.pop("read", UNSET)
        read: PageReadMode | Unset
        if isinstance(_read, Unset):
            read = UNSET
        else:
            read = PageReadMode(_read)

        device = d.pop("device", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        expires_in = d.pop("expiresIn", UNSET)

        callback_url = d.pop("callbackUrl", UNSET)

        scrape_task_input = cls(
            url=url,
            app=app,
            formats=formats,
            fresh_launch=fresh_launch,
            max_screens=max_screens,
            read=read,
            device=device,
            workspace_id=workspace_id,
            expires_in=expires_in,
            callback_url=callback_url,
        )

        scrape_task_input.additional_properties = d
        return scrape_task_input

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
