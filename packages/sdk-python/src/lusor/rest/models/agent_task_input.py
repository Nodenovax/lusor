from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar
from uuid import UUID

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.read_mode import ReadMode
from ..models.skill_language import SkillLanguage
from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.agent_task_input_schema import AgentTaskInputSchema


T = TypeVar("T", bound="AgentTaskInput")


@_attrs_define
class AgentTaskInput:
    """
    Attributes:
        prompt (str): The task, in plain words.
        schema (AgentTaskInputSchema | Unset): JSON Schema the final answer must satisfy. The run holds the
            answer to it, and the task's `data` is that answer.
        device (str | Unset): The id of the phone to run on. Pass it when the workspace has
            more than one phone.
        workspace_id (UUID | Unset): Workspace scope for a credential that can reach several. A
            workspace-bound API key may omit it.
        expires_in (int | Unset): Shortens the viewer link's life, in seconds (it is capped at six
            hours). The run's own end always shortens it further, so this
            only ever makes a link expire sooner. A viewer link is a
            credential: hand out the shortest one that does the job.
        max_credits (int | Unset): The most credits this run may spend, its whole bill: its AI,
            its Lusor cloud phone minutes and its recording minutes count
            together. The agent checks that total after each model reply and
            stops the run when it reaches `maxCredits`. On a Lusor cloud
            phone the phone meter also stops the run within 5 minutes once
            the minutes it has charged leave no room. The task then ends
            `failed` with `stopReason: "credit_limit_reached"`, and the bill
            never settles above `maxCredits`: what passes the cap is not
            billed. Internet data is billed monthly and doesn't count toward
            maxCredits. Without it a default cap applies; pass a higher or
            lower number to replace it. Applies to this run, not to later
            `interact` turns.
             Default: 10000.
        read (ReadMode | Unset): How the call reads the phone's screen, separate from what comes back.
            `hybrid` reads the phone's accessibility tree and checks it against
            the screen picture, which finds what the tree misses. `tree` reads
            the accessibility tree with no model: only as good as the app's tree,
            and slower on an iPhone. `screen` (beta) reads the screen picture
            alone: faster and cheaper, but it cannot see rows or labels the
            picture does not show. Without it the call reads `hybrid`, the
            default. Scrape and crawl have the screen picture judge where each
            page ends, so they take `hybrid` or `screen`; `tree` there is a
            `400 bad_request`. It applies to this call or turn only.
        skill_language (SkillLanguage | Unset): Language for built-in app skills loaded on this run or turn (`en` or
            `ko`). Case-insensitive BCP-47 tags whose primary subtag is `en` or `ko`
            (such as `en-US`, `ko-KR`, or `ko_KR`) are normalized to `en` or `ko`.
            Omitted on a new run defaults to `en`; omitted on a continuation turn
            inherits the session's persisted skill language.
        callback_url (str | Unset): Optional HTTPS URL to receive a signed POST webhook when this run
            completes or fails. Must use `https://`, contain no credentials or
            whitespace, and target a public host. Signed with the workspace's
            run webhook signing secret (`lusor-signature` header).
    """

    prompt: str
    schema: AgentTaskInputSchema | Unset = UNSET
    device: str | Unset = UNSET
    workspace_id: UUID | Unset = UNSET
    expires_in: int | Unset = UNSET
    max_credits: int | Unset = 10000
    read: ReadMode | Unset = UNSET
    skill_language: SkillLanguage | Unset = UNSET
    callback_url: str | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        prompt = self.prompt

        schema: dict[str, Any] | Unset = UNSET
        if not isinstance(self.schema, Unset):
            schema = self.schema.to_dict()

        device = self.device

        workspace_id: str | Unset = UNSET
        if not isinstance(self.workspace_id, Unset):
            workspace_id = str(self.workspace_id)

        expires_in = self.expires_in

        max_credits = self.max_credits

        read: str | Unset = UNSET
        if not isinstance(self.read, Unset):
            read = self.read.value

        skill_language: str | Unset = UNSET
        if not isinstance(self.skill_language, Unset):
            skill_language = self.skill_language.value

        callback_url = self.callback_url

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "prompt": prompt,
            }
        )
        if schema is not UNSET:
            field_dict["schema"] = schema
        if device is not UNSET:
            field_dict["device"] = device
        if workspace_id is not UNSET:
            field_dict["workspaceId"] = workspace_id
        if expires_in is not UNSET:
            field_dict["expiresIn"] = expires_in
        if max_credits is not UNSET:
            field_dict["maxCredits"] = max_credits
        if read is not UNSET:
            field_dict["read"] = read
        if skill_language is not UNSET:
            field_dict["skillLanguage"] = skill_language
        if callback_url is not UNSET:
            field_dict["callbackUrl"] = callback_url

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.agent_task_input_schema import AgentTaskInputSchema  # noqa: PLC0415

        d = dict(src_dict)
        prompt = d.pop("prompt")

        _schema = d.pop("schema", UNSET)
        schema: AgentTaskInputSchema | Unset
        if isinstance(_schema, Unset):
            schema = UNSET
        else:
            schema = AgentTaskInputSchema.from_dict(_schema)

        device = d.pop("device", UNSET)

        _workspace_id = d.pop("workspaceId", UNSET)
        workspace_id: UUID | Unset
        if isinstance(_workspace_id, Unset):
            workspace_id = UNSET
        else:
            workspace_id = UUID(_workspace_id)

        expires_in = d.pop("expiresIn", UNSET)

        max_credits = d.pop("maxCredits", UNSET)

        _read = d.pop("read", UNSET)
        read: ReadMode | Unset
        if isinstance(_read, Unset):
            read = UNSET
        else:
            read = ReadMode(_read)

        _skill_language = d.pop("skillLanguage", UNSET)
        skill_language: SkillLanguage | Unset
        if isinstance(_skill_language, Unset):
            skill_language = UNSET
        else:
            skill_language = SkillLanguage(_skill_language)

        callback_url = d.pop("callbackUrl", UNSET)

        agent_task_input = cls(
            prompt=prompt,
            schema=schema,
            device=device,
            workspace_id=workspace_id,
            expires_in=expires_in,
            max_credits=max_credits,
            read=read,
            skill_language=skill_language,
            callback_url=callback_url,
        )

        agent_task_input.additional_properties = d
        return agent_task_input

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
