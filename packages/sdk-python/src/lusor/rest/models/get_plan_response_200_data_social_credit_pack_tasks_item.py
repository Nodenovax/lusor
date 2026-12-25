from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.get_plan_response_200_data_social_credit_pack_tasks_item_id import (
    GetPlanResponse200DataSocialCreditPackTasksItemId,
)

T = TypeVar("T", bound="GetPlanResponse200DataSocialCreditPackTasksItem")


@_attrs_define
class GetPlanResponse200DataSocialCreditPackTasksItem:
    """
    Attributes:
        id (GetPlanResponse200DataSocialCreditPackTasksItemId): Social onboarding task identifier.
        label (str): Human-readable task label.
        url (str): Target URL for the social task.
        honor_credits (int): Credits granted on instant honor claim.
        verified_credits (int): Total credits granted when verified on a phone.
        remaining_credits (int): Credits still available to earn for this task.
        can_honor_claim (bool): Whether the task is open for instant honor claim.
        can_verify_on_phone (bool): Whether the task can be verified on a phone for full or top-up credits.
    """

    id: GetPlanResponse200DataSocialCreditPackTasksItemId
    label: str
    url: str
    honor_credits: int
    verified_credits: int
    remaining_credits: int
    can_honor_claim: bool
    can_verify_on_phone: bool
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        id = self.id.value

        label = self.label

        url = self.url

        honor_credits = self.honor_credits

        verified_credits = self.verified_credits

        remaining_credits = self.remaining_credits

        can_honor_claim = self.can_honor_claim

        can_verify_on_phone = self.can_verify_on_phone

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "id": id,
                "label": label,
                "url": url,
                "honorCredits": honor_credits,
                "verifiedCredits": verified_credits,
                "remainingCredits": remaining_credits,
                "canHonorClaim": can_honor_claim,
                "canVerifyOnPhone": can_verify_on_phone,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        id = GetPlanResponse200DataSocialCreditPackTasksItemId(d.pop("id"))

        label = d.pop("label")

        url = d.pop("url")

        honor_credits = d.pop("honorCredits")

        verified_credits = d.pop("verifiedCredits")

        remaining_credits = d.pop("remainingCredits")

        can_honor_claim = d.pop("canHonorClaim")

        can_verify_on_phone = d.pop("canVerifyOnPhone")

        get_plan_response_200_data_social_credit_pack_tasks_item = cls(
            id=id,
            label=label,
            url=url,
            honor_credits=honor_credits,
            verified_credits=verified_credits,
            remaining_credits=remaining_credits,
            can_honor_claim=can_honor_claim,
            can_verify_on_phone=can_verify_on_phone,
        )

        get_plan_response_200_data_social_credit_pack_tasks_item.additional_properties = d
        return get_plan_response_200_data_social_credit_pack_tasks_item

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
