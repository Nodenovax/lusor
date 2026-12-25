from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.webhook_event_type import WebhookEventType
from ..models.webhook_run_kind import WebhookRunKind
from ..types import UNSET, Unset

T = TypeVar("T", bound="WebhookCreateInput")


@_attrs_define
class WebhookCreateInput:
    """
    Attributes:
        url (str): Public HTTPS destination URL without credentials or whitespace.
        events (list[WebhookEventType]): Non-empty list of run events to deliver.
        kinds (list[WebhookRunKind] | Unset): Optional run kinds filter. Defaults to all four kinds (`agent`, `crawl`,
            `scrape`, `search`).
        workspace_id (UUID | Unset): Workspace scope for a credential that can reach several. A workspace-bound API key
            may omit it.
    """

    url: str
    events: list[WebhookEventType]
    kinds: list[WebhookRunKind] | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        url = self.url

        events = []
        for events_item_data in self.events:
            events_item = events_item_data.value
            events.append(events_item)

        kinds: list[str] | Unset = UNSET
        if not isinstance(self.kinds, Unset):
            kinds = []
            for kinds_item_data in self.kinds:
                kinds_item = kinds_item_data.value
                kinds.append(kinds_item)

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "url": url,
                "events": events,
            }
        )
        if kinds is not UNSET:
            field_dict["kinds"] = kinds
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        url = d.pop("url")

        events = []
        _events = d.pop("events")
        for events_item_data in _events:
            events_item = WebhookEventType(events_item_data)

            events.append(events_item)

        _kinds = d.pop("kinds", UNSET)
        kinds: list[WebhookRunKind] | Unset = UNSET
        if _kinds is not UNSET:
            kinds = []
            for kinds_item_data in _kinds:
                kinds_item = WebhookRunKind(kinds_item_data)

                kinds.append(kinds_item)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        webhook_create_input = cls(
            url=url,
            events=events,
            kinds=kinds,
            workspace_id=workspace_id,
        )

        webhook_create_input.additional_properties = d
        return webhook_create_input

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
