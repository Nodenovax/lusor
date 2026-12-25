from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.data_youtube_comments_input_sort import DataYoutubeCommentsInputSort
from ..types import UNSET, Unset

T = TypeVar("T", bound="DataYoutubeCommentsInput")


@_attrs_define
class DataYoutubeCommentsInput:
    """
    Attributes:
        video_id (str): YouTube 11-character video ID or URL.
        sort (DataYoutubeCommentsInputSort | Unset): Comment sort order. Default: DataYoutubeCommentsInputSort.TOP.
        limit (int | Unset): Maximum number of comments to return. Default: 20.
        cursor (str | Unset): Pagination cursor from a previous response's `nextCursor`.
        workspace_id (UUID | Unset): Optional workspace UUID for credentials that can access multiple workspaces.
    """

    video_id: str
    sort: DataYoutubeCommentsInputSort | Unset = DataYoutubeCommentsInputSort.TOP
    limit: int | Unset = 20
    cursor: str | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        video_id = self.video_id

        sort: str | Unset = UNSET
        if not isinstance(self.sort, Unset):
            sort = self.sort.value

        limit = self.limit

        cursor = self.cursor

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
        if sort is not UNSET:
            field_dict["sort"] = sort
        if limit is not UNSET:
            field_dict["limit"] = limit
        if cursor is not UNSET:
            field_dict["cursor"] = cursor
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        video_id = d.pop("videoId")

        _sort = d.pop("sort", UNSET)
        sort: DataYoutubeCommentsInputSort | Unset
        if isinstance(_sort, Unset):
            sort = UNSET
        else:
            sort = DataYoutubeCommentsInputSort(_sort)

        limit = d.pop("limit", UNSET)

        cursor = d.pop("cursor", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        data_youtube_comments_input = cls(
            video_id=video_id,
            sort=sort,
            limit=limit,
            cursor=cursor,
            workspace_id=workspace_id,
        )

        data_youtube_comments_input.additional_properties = d
        return data_youtube_comments_input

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
