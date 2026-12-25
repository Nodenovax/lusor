from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar, cast
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.device_change_preview_currency import DeviceChangePreviewCurrency
from ..types import UNSET, Unset

T = TypeVar("T", bound="DeviceChangePreview")


@_attrs_define
class DeviceChangePreview:
    """
    Attributes:
        preview_id (UUID):
        quantity (int): Lusor Phones on the plan after the change.
        currency (DeviceChangePreviewCurrency):
        due_today (int): US cents charged when the change is confirmed (0 for a removal).
        credit_today (int): US cents credited to the account balance when the change is confirmed (0 for a deploy).
        total_at_renewal (int): US cents of the next full invoice after the change.
        expires_at (int): Unix seconds after which the quote cannot be confirmed.
        internet_exit_country (None | str): The new phone's Internet exit country; null for a removal.
        inbox_quantity_change (int | Unset): Paid Agent Mail addresses ($2/mo each) the same change adds or removes.
            Included Agent Mail addresses come from the workspace's App plan allowance or a grandfathered allowance. Phone
            previews do not change Agent Mail billing, so a phone addition or removal reports 0. Absent on older previews.
        subtotal (int | Unset): US cents, the invoice subtotal before invoice-level discounts and tax, with item-level
            discounts already applied (negative for a removal's credit).
        tax (int | Unset): US cents of tax added on top of that subtotal (exclusive tax; inclusive tax is already inside
            the subtotal), so that subtotal - discountToday + tax is the invoice total.
        discount_today (int | Unset): US cents of discounts itemized on the invoice billed now. Discounts already netted
            into prorated amounts are not counted. Absent on older previews.
        discount_at_renewal (int | Unset): US cents of discounts itemized on the next full invoice. Absent on older
            previews.
        subtotal_at_renewal (int | Unset): US cents, the next full invoice's subtotal before invoice-level discounts and
            added tax, so that subtotalAtRenewal - discountAtRenewal + taxAtRenewal = totalAtRenewal. Absent on older
            previews.
        tax_at_renewal (int | Unset): US cents of tax added on top of that subtotal (exclusive tax; inclusive tax is
            already inside the subtotal). Absent on older previews.
        device_region (None | str | Unset): Optional Cloud Android device region selected for the new phone; null when
            omitted or for a removal.
    """

    preview_id: UUID
    quantity: int
    currency: DeviceChangePreviewCurrency
    due_today: int
    credit_today: int
    total_at_renewal: int
    expires_at: int
    internet_exit_country: None | str
    inbox_quantity_change: int | Unset = UNSET
    subtotal: int | Unset = UNSET
    tax: int | Unset = UNSET
    discount_today: int | Unset = UNSET
    discount_at_renewal: int | Unset = UNSET
    subtotal_at_renewal: int | Unset = UNSET
    tax_at_renewal: int | Unset = UNSET
    device_region: None | str | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        preview_id = str(self.preview_id)

        quantity = self.quantity

        currency = self.currency.value

        due_today = self.due_today

        credit_today = self.credit_today

        total_at_renewal = self.total_at_renewal

        expires_at = self.expires_at

        internet_exit_country: None | str
        internet_exit_country = self.internet_exit_country

        inbox_quantity_change = self.inbox_quantity_change

        subtotal = self.subtotal

        tax = self.tax

        discount_today = self.discount_today

        discount_at_renewal = self.discount_at_renewal

        subtotal_at_renewal = self.subtotal_at_renewal

        tax_at_renewal = self.tax_at_renewal

        device_region: None | str | Unset
        if isinstance(self.device_region, Unset):
            device_region = UNSET
        else:
            device_region = self.device_region

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "previewId": preview_id,
                "quantity": quantity,
                "currency": currency,
                "dueToday": due_today,
                "creditToday": credit_today,
                "totalAtRenewal": total_at_renewal,
                "expiresAt": expires_at,
                "internetExitCountry": internet_exit_country,
            }
        )
        if inbox_quantity_change is not UNSET:
            field_dict["inboxQuantityChange"] = inbox_quantity_change
        if subtotal is not UNSET:
            field_dict["subtotal"] = subtotal
        if tax is not UNSET:
            field_dict["tax"] = tax
        if discount_today is not UNSET:
            field_dict["discountToday"] = discount_today
        if discount_at_renewal is not UNSET:
            field_dict["discountAtRenewal"] = discount_at_renewal
        if subtotal_at_renewal is not UNSET:
            field_dict["subtotalAtRenewal"] = subtotal_at_renewal
        if tax_at_renewal is not UNSET:
            field_dict["taxAtRenewal"] = tax_at_renewal
        if device_region is not UNSET:
            field_dict["deviceRegion"] = device_region

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        preview_id = UUID(d.pop("previewId"))

        quantity = d.pop("quantity")

        currency = DeviceChangePreviewCurrency(d.pop("currency"))

        due_today = d.pop("dueToday")

        credit_today = d.pop("creditToday")

        total_at_renewal = d.pop("totalAtRenewal")

        expires_at = d.pop("expiresAt")

        def _parse_internet_exit_country(data: object) -> None | str:
            if data is None:
                return data
            return cast(None | str, data)

        internet_exit_country = _parse_internet_exit_country(d.pop("internetExitCountry"))

        inbox_quantity_change = d.pop("inboxQuantityChange", UNSET)

        subtotal = d.pop("subtotal", UNSET)

        tax = d.pop("tax", UNSET)

        discount_today = d.pop("discountToday", UNSET)

        discount_at_renewal = d.pop("discountAtRenewal", UNSET)

        subtotal_at_renewal = d.pop("subtotalAtRenewal", UNSET)

        tax_at_renewal = d.pop("taxAtRenewal", UNSET)

        def _parse_device_region(data: object) -> None | str | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            return cast(None | str | Unset, data)

        device_region = _parse_device_region(d.pop("deviceRegion", UNSET))

        device_change_preview = cls(
            preview_id=preview_id,
            quantity=quantity,
            currency=currency,
            due_today=due_today,
            credit_today=credit_today,
            total_at_renewal=total_at_renewal,
            expires_at=expires_at,
            internet_exit_country=internet_exit_country,
            inbox_quantity_change=inbox_quantity_change,
            subtotal=subtotal,
            tax=tax,
            discount_today=discount_today,
            discount_at_renewal=discount_at_renewal,
            subtotal_at_renewal=subtotal_at_renewal,
            tax_at_renewal=tax_at_renewal,
            device_region=device_region,
        )

        device_change_preview.additional_properties = d
        return device_change_preview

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
