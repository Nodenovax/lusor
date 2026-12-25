from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..types import UNSET, Unset

T = TypeVar("T", bound="DataYoutubeTranscriptInput")


@_attrs_define
class DataYoutubeTranscriptInput:
    """
    Attributes:
        video_id (str): YouTube 11-character video ID or URL.
        language (str | Unset): Preferred ISO caption language code (for example `"en"`).
        prefer_manual (bool | Unset): Prefer manual captions over auto-generated captions when both exist. Default:
            True.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    video_id: str
    language: str | Unset = UNSET
    prefer_manual: bool | Unset = True
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        video_id = self.video_id

        language = self.language

        prefer_manual = self.prefer_manual

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "videoId": video_id,
            }
        )
        if language is not UNSET:
            field_dict["language"] = language
        if prefer_manual is not UNSET:
            field_dict["preferManual"] = prefer_manual
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        video_id = d.pop("videoId")

        language = d.pop("language", UNSET)

        prefer_manual = d.pop("preferManual", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_youtube_transcript_input = cls(
            video_id=video_id,
            language=language,
            prefer_manual=prefer_manual,
            workspace_id=workspace_id,
        )

        data_youtube_transcript_input.additional_properties = d
        return data_youtube_transcript_input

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
