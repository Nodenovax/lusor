from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..types import UNSET, Unset

T = TypeVar("T", bound="DataTiktokVideoInput")


@_attrs_define
class DataTiktokVideoInput:
    """Provide either `url` or `videoId`.

    Attributes:
        url (str | Unset): Public `https://` TikTok video URL on an allowed TikTok host (`www.tiktok.com`, `tiktok.com`,
            `m.tiktok.com`, `vm.tiktok.com`, `vt.tiktok.com`) whose path contains a numeric video ID (for example
            `https://www.tiktok.com/@handle/video/1234567890` or `/video/1234567890`). Opaque short share links without a
            numeric video ID in the path (such as `https://vm.tiktok.com/<code>`) are not expanded and return 400; pass
            `videoId` directly when known.
        video_id (str | Unset): Numeric TikTok video ID.
        handle (str | Unset): Optional creator handle when passing `videoId`.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    url: str | Unset = UNSET
    video_id: str | Unset = UNSET
    handle: str | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        url = self.url

        video_id = self.video_id

        handle = self.handle

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update({})
        if url is not UNSET:
            field_dict["url"] = url
        if video_id is not UNSET:
            field_dict["videoId"] = video_id
        if handle is not UNSET:
            field_dict["handle"] = handle
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        url = d.pop("url", UNSET)

        video_id = d.pop("videoId", UNSET)

        handle = d.pop("handle", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_tiktok_video_input = cls(
            url=url,
            video_id=video_id,
            handle=handle,
            workspace_id=workspace_id,
        )

        data_tiktok_video_input.additional_properties = d
        return data_tiktok_video_input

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
