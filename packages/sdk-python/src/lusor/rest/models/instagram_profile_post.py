from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.instagram_profile_post_media_type import InstagramProfilePostMediaType

T = TypeVar("T", bound="InstagramProfilePost")


@_attrs_define
class InstagramProfilePost:
    """
    Attributes:
        shortcode (None | str):
        caption (None | str):
        media_type (InstagramProfilePostMediaType):
        image_url (None | str):
        web_url (str):
        app_url (str):
    """

    shortcode: None | str
    caption: None | str
    media_type: InstagramProfilePostMediaType
    image_url: None | str
    web_url: str
    app_url: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        shortcode: None | str
        shortcode = self.shortcode

        caption: None | str
        caption = self.caption

        media_type = self.media_type.value

        image_url: None | str
        image_url = self.image_url

        web_url = self.web_url

        app_url = self.app_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "shortcode": shortcode,
                "caption": caption,
                "mediaType": media_type,
                "imageUrl": image_url,
                "webUrl": web_url,
                "appUrl": app_url,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)

        def _parse_shortcode(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        shortcode = _parse_shortcode(d.pop("shortcode"))

        def _parse_caption(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        caption = _parse_caption(d.pop("caption"))

        media_type = InstagramProfilePostMediaType(d.pop("mediaType"))

        def _parse_image_url(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        image_url = _parse_image_url(d.pop("imageUrl"))

        web_url = d.pop("webUrl")

        app_url = d.pop("appUrl")

        instagram_profile_post = cls(
            shortcode=shortcode,
            caption=caption,
            media_type=media_type,
            image_url=image_url,
            web_url=web_url,
            app_url=app_url,
        )

        instagram_profile_post.additional_properties = d
        return instagram_profile_post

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
