from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.youtube_comments_data_sort import YoutubeCommentsDataSort

if TYPE_CHECKING:
    from ..models.youtube_comment import YoutubeComment


T = TypeVar("T", bound="YoutubeCommentsData")


@_attrs_define
class YoutubeCommentsData:
    """
    Attributes:
        video_id (str):
        sort (YoutubeCommentsDataSort):
        count (int):
        next_cursor (None | str):
        comments (list[YoutubeComment]):
    """

    video_id: str
    sort: YoutubeCommentsDataSort
    count: int
    next_cursor: None | str
    comments: list[YoutubeComment]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        video_id = self.video_id

        sort = self.sort.value

        count = self.count

        next_cursor: None | str
        next_cursor = self.next_cursor

        comments = []
        for comments_item_data in self.comments:
            comments_item = comments_item_data.to_dict()
            comments.append(comments_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "videoId": video_id,
                "sort": sort,
                "count": count,
                "nextCursor": next_cursor,
                "comments": comments,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.youtube_comment import YoutubeComment  # noqa: PLC0415

        d = dict(src_dict)
        video_id = d.pop("videoId")

        sort = YoutubeCommentsDataSort(d.pop("sort"))

        count = d.pop("count")

        def _parse_next_cursor(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        next_cursor = _parse_next_cursor(d.pop("nextCursor"))

        comments = []
        _comments = d.pop("comments")
        for comments_item_data in _comments:
            comments_item = YoutubeComment.from_dict(comments_item_data)

            comments.append(comments_item)

        youtube_comments_data = cls(
            video_id=video_id,
            sort=sort,
            count=count,
            next_cursor=next_cursor,
            comments=comments,
        )

        youtube_comments_data.additional_properties = d
        return youtube_comments_data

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
