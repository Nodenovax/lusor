from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="GetPlanResponse200DataGithubStarBonus")


@_attrs_define
class GetPlanResponse200DataGithubStarBonus:
    """Present only when `creditsRemaining` is 0 and the
    verified workspace has an open, unclaimed GitHub star
    bonus. Omitted when credits remain, when the bonus is
    ineligible or already claimed, or when workspace
    eligibility cannot be confirmed.

        Attributes:
            workspace_id (UUID): Verified workspace UUID eligible for the bonus.
            manual_credits (int): Credits available to claim now in the dashboard.
            total_credits (int): Total credits available after phone verification.
    """

    workspace_id: UUID
    manual_credits: int
    total_credits: int
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        workspace_id = str(self.workspace_id)

        manual_credits = self.manual_credits

        total_credits = self.total_credits

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "workspaceId": workspace_id,
                "manualCredits": manual_credits,
                "totalCredits": total_credits,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        d = dict(src_dict)
        workspace_id = UUID(d.pop("workspaceId"))

        manual_credits = d.pop("manualCredits")

        total_credits = d.pop("totalCredits")

        get_plan_response_200_data_github_star_bonus = cls(
            workspace_id=workspace_id,
            manual_credits=manual_credits,
            total_credits=total_credits,
        )

        get_plan_response_200_data_github_star_bonus.additional_properties = d
        return get_plan_response_200_data_github_star_bonus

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
