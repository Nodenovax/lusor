from __future__ import annotations

import datetime
from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.agent_device import AgentDevice
    from ..models.agent_turn import AgentTurn


T = TypeVar("T", bound="AgentDetail")


@_attrs_define
class AgentDetail:
    """
    Attributes:
        id (UUID):
        workspace_id (UUID):
        name (str):
        color (str):
        avatar (None | str): Avatar id, `<group>/<name>` (for example `emojis/rocket`).
        description (None | str):
        model (str): The agent's provider-qualified model id, for example `deepseek/deepseek-flash`.
        is_primary (bool): Whether this is the workspace's primary agent.
        archived_at (datetime.datetime | None):
        purge_after (datetime.datetime | None):
        created_at (datetime.datetime):
        updated_at (datetime.datetime):
        last_turn_at (datetime.datetime | None):
        last_turn_snippet (None | str):
        devices (list[AgentDevice]):
        turns (list[AgentTurn]): Newest page of history, oldest-first.
        turns_cursor (None | str): Opaque cursor for the next OLDER page; null when history is exhausted.
        turns_has_more (bool):
        activity_at (datetime.datetime | Unset): Roster sort key (newest session, else creation time). Roster reads
            only.
    """

    id: UUID
    workspace_id: UUID
    name: str
    color: str
    avatar: None | str
    description: None | str
    model: str
    is_primary: bool
    archived_at: datetime.datetime | None
    purge_after: datetime.datetime | None
    created_at: datetime.datetime
    updated_at: datetime.datetime
    last_turn_at: datetime.datetime | None
    last_turn_snippet: None | str
    devices: list[AgentDevice]
    turns: list[AgentTurn]
    turns_cursor: None | str
    turns_has_more: bool
    activity_at: datetime.datetime | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        id = str(self.id)

        workspace_id = str(self.workspace_id)

        name = self.name

        color = self.color

        avatar: None | str
        avatar = self.avatar

        description: None | str
        description = self.description

        model = self.model

        is_primary = self.is_primary

        archived_at: None | str
        if isinstance(self.archived_at, datetime.datetime):
            archived_at = self.archived_at.isoformat()
        else:
            archived_at = self.archived_at

        purge_after: None | str
        if isinstance(self.purge_after, datetime.datetime):
            purge_after = self.purge_after.isoformat()
        else:
            purge_after = self.purge_after

        created_at = self.created_at.isoformat()

        updated_at = self.updated_at.isoformat()

        last_turn_at: None | str
        if isinstance(self.last_turn_at, datetime.datetime):
            last_turn_at = self.last_turn_at.isoformat()
        else:
            last_turn_at = self.last_turn_at

        last_turn_snippet: None | str
        last_turn_snippet = self.last_turn_snippet

        devices = []
        for devices_item_data in self.devices:
            devices_item = devices_item_data.to_dict()
            devices.append(devices_item)

        turns = []
        for turns_item_data in self.turns:
            turns_item = turns_item_data.to_dict()
            turns.append(turns_item)

        turns_cursor: None | str
        turns_cursor = self.turns_cursor

        turns_has_more = self.turns_has_more

        activity_at: str | Unset = UNSET
        if not isinstance(self.activity_at, Unset):
            activity_at = self.activity_at.isoformat()

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "id": id,
                "workspaceId": workspace_id,
                "name": name,
                "color": color,
                "avatar": avatar,
                "description": description,
                "model": model,
                "isPrimary": is_primary,
                "archivedAt": archived_at,
                "purgeAfter": purge_after,
                "createdAt": created_at,
                "updatedAt": updated_at,
                "lastTurnAt": last_turn_at,
                "lastTurnSnippet": last_turn_snippet,
                "devices": devices,
                "turns": turns,
                "turnsCursor": turns_cursor,
                "turnsHasMore": turns_has_more,
            }
        )
        if activity_at is not UNSET:
            field_dict["activityAt"] = activity_at

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.agent_device import AgentDevice  # noqa: PLC0415
        from ..models.agent_turn import AgentTurn  # noqa: PLC0415

        d = dict(src_dict)
        id = UUID(d.pop("id"))

        workspace_id = UUID(d.pop("workspaceId"))

        name = d.pop("name")

        color = d.pop("color")

        def _parse_avatar(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        avatar = _parse_avatar(d.pop("avatar"))

        def _parse_description(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        description = _parse_description(d.pop("description"))

        model = d.pop("model")

        is_primary = d.pop("isPrimary")

        def _parse_archived_at(data: object) -> datetime.datetime | None:
            if data is None:
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                archived_at_type_0 = datetime.datetime.fromisoformat(data)

                return archived_at_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None, data)

        archived_at = _parse_archived_at(d.pop("archivedAt"))

        def _parse_purge_after(data: object) -> datetime.datetime | None:
            if data is None:
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                purge_after_type_0 = datetime.datetime.fromisoformat(data)

                return purge_after_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None, data)

        purge_after = _parse_purge_after(d.pop("purgeAfter"))

        created_at = datetime.datetime.fromisoformat(d.pop("createdAt"))

        updated_at = datetime.datetime.fromisoformat(d.pop("updatedAt"))

        def _parse_last_turn_at(data: object) -> datetime.datetime | None:
            if data is None:
                return data
            try:
                if not isinstance(data, str):
                    raise TypeError()
                last_turn_at_type_0 = datetime.datetime.fromisoformat(data)

                return last_turn_at_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(datetime.datetime | None, data)

        last_turn_at = _parse_last_turn_at(d.pop("lastTurnAt"))

        def _parse_last_turn_snippet(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        last_turn_snippet = _parse_last_turn_snippet(d.pop("lastTurnSnippet"))

        devices = []
        _devices = d.pop("devices")
        for devices_item_data in _devices:
            devices_item = AgentDevice.from_dict(devices_item_data)

            devices.append(devices_item)

        turns = []
        _turns = d.pop("turns")
        for turns_item_data in _turns:
            turns_item = AgentTurn.from_dict(turns_item_data)

            turns.append(turns_item)

        def _parse_turns_cursor(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        turns_cursor = _parse_turns_cursor(d.pop("turnsCursor"))

        turns_has_more = d.pop("turnsHasMore")

        _activity_at = d.pop("activityAt", UNSET)
        activity_at: datetime.datetime | Unset
        if isinstance(_activity_at, Unset):
            activity_at = UNSET
        else:
            activity_at = datetime.datetime.fromisoformat(_activity_at)

        agent_detail = cls(
            id=id,
            workspace_id=workspace_id,
            name=name,
            color=color,
            avatar=avatar,
            description=description,
            model=model,
            is_primary=is_primary,
            archived_at=archived_at,
            purge_after=purge_after,
            created_at=created_at,
            updated_at=updated_at,
            last_turn_at=last_turn_at,
            last_turn_snippet=last_turn_snippet,
            devices=devices,
            turns=turns,
            turns_cursor=turns_cursor,
            turns_has_more=turns_has_more,
            activity_at=activity_at,
        )

        agent_detail.additional_properties = d
        return agent_detail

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
