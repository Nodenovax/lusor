from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.skill_language import SkillLanguage
from ..types import UNSET, Unset

T = TypeVar("T", bound="ContinueSessionInput")


@_attrs_define
class ContinueSessionInput:
    """
    Attributes:
        prompt (str): The follow-up message.
        max_duration_secs (int | Unset): Optional cap on the follow-up run's duration, in seconds. The server applies
            its own upper bound.
        skill_language (SkillLanguage | Unset): Language for built-in app skills loaded on this run or turn (`en` or
            `ko`). Case-insensitive BCP-47 tags whose primary subtag is `en` or `ko`
            (such as `en-US`, `ko-KR`, or `ko_KR`) are normalized to `en` or `ko`.
            Omitted on a new run defaults to `en`; omitted on a continuation turn
            inherits the session's persisted skill language.
        workspace_id (UUID | Unset): Optional for workspace-scoped API keys.
    """

    prompt: str
    max_duration_secs: int | Unset = UNSET
    skill_language: SkillLanguage | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        prompt = self.prompt

        max_duration_secs = self.max_duration_secs

        skill_language: str | Unset = UNSET
        if not isinstance(self.skill_language, Unset):
            skill_language = self.skill_language.value

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "prompt": prompt,
            }
        )
        if max_duration_secs is not UNSET:
            field_dict["maxDurationSecs"] = max_duration_secs
        if skill_language is not UNSET:
            field_dict["skillLanguage"] = skill_language
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        prompt = d.pop("prompt")

        max_duration_secs = d.pop("maxDurationSecs", UNSET)

        _skill_language = d.pop("skillLanguage", UNSET)
        skill_language: SkillLanguage | Unset
        if isinstance(_skill_language, Unset):
            skill_language = UNSET
        else:
            skill_language = SkillLanguage(_skill_language)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        continue_session_input = cls(
            prompt=prompt,
            max_duration_secs=max_duration_secs,
            skill_language=skill_language,
            workspace_id=workspace_id,
        )

        continue_session_input.additional_properties = d
        return continue_session_input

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
