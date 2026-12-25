from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

if TYPE_CHECKING:
    from ..models.get_plan_response_200_data_social_credit_pack_tasks_item import (
        GetPlanResponse200DataSocialCreditPackTasksItem,
    )


T = TypeVar("T", bound="GetPlanResponse200DataSocialCreditPack")


@_attrs_define
class GetPlanResponse200DataSocialCreditPack:
    """Present only when `creditsRemaining` is 0 and the
    verified workspace has at least one eligible social
    onboarding task with remaining credits. Omitted when
    credits remain, when no eligible social tasks remain,
    or when workspace eligibility cannot be confirmed.

        Attributes:
            workspace_id (UUID): Verified workspace UUID eligible for the social credit pack.
            available_count (int): Number of eligible social tasks with remaining credits.
            honor_credits_available (int): Credits available to claim now without phone verification.
            total_credits_available (int): Total remaining credits across all available social tasks after phone
                verification.
            tasks (list[GetPlanResponse200DataSocialCreditPackTasksItem]): Available social onboarding tasks in display
                order.
    """

    workspace_id: UUID
    available_count: int
    honor_credits_available: int
    total_credits_available: int
    tasks: list[GetPlanResponse200DataSocialCreditPackTasksItem]
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        workspace_id = str(self.workspace_id)

        available_count = self.available_count

        honor_credits_available = self.honor_credits_available

        total_credits_available = self.total_credits_available

        tasks = []
        for tasks_item_data in self.tasks:
            tasks_item = tasks_item_data.to_dict()
            tasks.append(tasks_item)

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "workspaceId": workspace_id,
                "availableCount": available_count,
                "honorCreditsAvailable": honor_credits_available,
                "totalCreditsAvailable": total_credits_available,
                "tasks": tasks,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.get_plan_response_200_data_social_credit_pack_tasks_item import (
            GetPlanResponse200DataSocialCreditPackTasksItem,  # noqa: PLC0415
        )

        d = dict(src_dict)
        workspace_id = UUID(d.pop("workspaceId"))

        available_count = d.pop("availableCount")

        honor_credits_available = d.pop("honorCreditsAvailable")

        total_credits_available = d.pop("totalCreditsAvailable")

        tasks = []
        _tasks = d.pop("tasks")
        for tasks_item_data in _tasks:
            tasks_item = GetPlanResponse200DataSocialCreditPackTasksItem.from_dict(tasks_item_data)

            tasks.append(tasks_item)

        get_plan_response_200_data_social_credit_pack = cls(
            workspace_id=workspace_id,
            available_count=available_count,
            honor_credits_available=honor_credits_available,
            total_credits_available=total_credits_available,
            tasks=tasks,
        )

        get_plan_response_200_data_social_credit_pack.additional_properties = d
        return get_plan_response_200_data_social_credit_pack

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
