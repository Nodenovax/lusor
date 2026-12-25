from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar

from attrs import define as _attrs_define
from attrs import field as _attrs_field

if TYPE_CHECKING:
    from ..models.amazon_search_item import AmazonSearchItem


T = TypeVar("T", bound="AmazonSearchData")


@_attrs_define
class AmazonSearchData:
    """
    Attributes:
        query (str):
        country (str):
        page (int):
        count (int):
        products (list[AmazonSearchItem]):
    """

    query: str
    country: str
    page: int
    count: int
    products: list[AmazonSearchItem]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        query = self.query

        country = self.country

        page = self.page

        count = self.count

        products = []
        for products_item_data in self.products:
            products_item = products_item_data.to_dict()
            products.append(products_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "query": query,
                "country": country,
                "page": page,
                "count": count,
                "products": products,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.amazon_search_item import AmazonSearchItem  # noqa: PLC0415

        d = dict(src_dict)
        query = d.pop("query")

        country = d.pop("country")

        page = d.pop("page")

        count = d.pop("count")

        products = []
        _products = d.pop("products")
        for products_item_data in _products:
            products_item = AmazonSearchItem.from_dict(products_item_data)

            products.append(products_item)

        amazon_search_data = cls(
            query=query,
            country=country,
            page=page,
            count=count,
            products=products,
        )

        amazon_search_data.additional_properties = d
        return amazon_search_data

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
