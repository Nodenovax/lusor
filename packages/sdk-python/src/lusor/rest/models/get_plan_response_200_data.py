from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.get_plan_response_200_data_plan import GetPlanResponse200DataPlan
from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.get_plan_response_200_data_github_star_bonus import GetPlanResponse200DataGithubStarBonus
    from ..models.get_plan_response_200_data_social_credit_pack import GetPlanResponse200DataSocialCreditPack


T = TypeVar("T", bound="GetPlanResponse200Data")


@_attrs_define
class GetPlanResponse200Data:
    """
    Attributes:
        plan (GetPlanResponse200DataPlan): The plan (see lusor.ai/pricing).
        credits_remaining (int): Credits left to spend.
        github_star_bonus (GetPlanResponse200DataGithubStarBonus | Unset): Present only when `creditsRemaining` is 0 and
            the
            verified workspace has an open, unclaimed GitHub star
            bonus. Omitted when credits remain, when the bonus is
            ineligible or already claimed, or when workspace
            eligibility cannot be confirmed.
        social_credit_pack (GetPlanResponse200DataSocialCreditPack | Unset): Present only when `creditsRemaining` is 0
            and the
            verified workspace has at least one eligible social
            onboarding task with remaining credits. Omitted when
            credits remain, when no eligible social tasks remain,
            or when workspace eligibility cannot be confirmed.
    """

    plan: GetPlanResponse200DataPlan
    credits_remaining: int
    github_star_bonus: GetPlanResponse200DataGithubStarBonus | Unset = UNSET
    social_credit_pack: GetPlanResponse200DataSocialCreditPack | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        plan = self.plan.value

        credits_remaining = self.credits_remaining

        github_star_bonus: dict[str, Any] | Unset = UNSET
        if not isinstance(self.github_star_bonus, Unset):
            github_star_bonus = self.github_star_bonus.to_dict()

        social_credit_pack: dict[str, Any] | Unset = UNSET
        if not isinstance(self.social_credit_pack, Unset):
            social_credit_pack = self.social_credit_pack.to_dict()

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "plan": plan,
                "creditsRemaining": credits_remaining,
            }
        )
        if github_star_bonus is not UNSET:
            field_dict["githubStarBonus"] = github_star_bonus
        if social_credit_pack is not UNSET:
            field_dict["socialCreditPack"] = social_credit_pack

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.get_plan_response_200_data_github_star_bonus import GetPlanResponse200DataGithubStarBonus  # noqa: PLC0415
        from ..models.get_plan_response_200_data_social_credit_pack import GetPlanResponse200DataSocialCreditPack  # noqa: PLC0415

        d = dict(src_dict)
        plan = GetPlanResponse200DataPlan(d.pop("plan"))

        credits_remaining = d.pop("creditsRemaining")

        _github_star_bonus = d.pop("githubStarBonus", UNSET)
        github_star_bonus: GetPlanResponse200DataGithubStarBonus | Unset
        if isinstance(_github_star_bonus, Unset):
            github_star_bonus = UNSET
        else:
            github_star_bonus = GetPlanResponse200DataGithubStarBonus.from_dict(_github_star_bonus)

        _social_credit_pack = d.pop("socialCreditPack", UNSET)
        social_credit_pack: GetPlanResponse200DataSocialCreditPack | Unset
        if isinstance(_social_credit_pack, Unset):
            social_credit_pack = UNSET
        else:
            social_credit_pack = GetPlanResponse200DataSocialCreditPack.from_dict(_social_credit_pack)

        get_plan_response_200_data = cls(
            plan=plan,
            credits_remaining=credits_remaining,
            github_star_bonus=github_star_bonus,
            social_credit_pack=social_credit_pack,
        )

        get_plan_response_200_data.additional_properties = d
        return get_plan_response_200_data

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
