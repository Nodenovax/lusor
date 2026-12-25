from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..models.skill_language import SkillLanguage
from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.create_session_input_schema_type_0 import CreateSessionInputSchemaType0


T = TypeVar("T", bound="CreateSessionInput")


@_attrs_define
class CreateSessionInput:
    """
    Attributes:
        prompt (str):
        max_duration_secs (int | Unset): Optional cap on the run's duration, in seconds. The server applies its own
            upper bound.
        recording (bool | Unset): Record a video of the run. Omitted records it; `false` opts out. Default: True.
        stealth_input (bool | Unset): Run every device action of this session in human-like (stealth)
            mode: jittered tap timing, curved swipe paths and a per-key
            typing delay. Refused at create with
            `412 unsupported_stealth_input` when the phone's agent does not
            support it, so a run never starts only to fail on its first tap.
        schema (CreateSessionInputSchemaType0 | None | Unset):
        app (None | str | Unset):
        secrets (list[str] | Unset): Saved workspace secrets this run may use, by reference:
            `<item_slug>.<field>`, for example `gmail.password`. Values are
            never sent in the request; the agent types them on the phone
            without the model ever seeing them. Every name must already be
            saved in the workspace (`GET /v1/workspaces/{workspaceId}/vault`
            lists them), otherwise the request fails with `422`
            `unknown_secret`. Omitted: the run may use every secret saved in
            the workspace. `[]`: none.
        model (None | str | Unset): Provider-qualified model id for this run. Omitted, `null` or
            `auto` runs the default model, `deepseek/deepseek-flash`.
        skill_language (SkillLanguage | Unset): Language for built-in app skills loaded on this run or turn (`en` or
            `ko`). Case-insensitive BCP-47 tags whose primary subtag is `en` or `ko`
            (such as `en-US`, `ko-KR`, or `ko_KR`) are normalized to `en` or `ko`.
            Omitted on a new run defaults to `en`; omitted on a continuation turn
            inherits the session's persisted skill language.
        idempotency_key (str | Unset): Key for retry safety. The `Idempotency-Key`
            header takes precedence over this body field.
    """

    prompt: str
    max_duration_secs: int | Unset = UNSET
    recording: bool | Unset = True
    stealth_input: bool | Unset = UNSET
    schema: CreateSessionInputSchemaType0 | None | Unset = UNSET
    app: None | str | Unset = UNSET
    secrets: list[str] | Unset = UNSET
    model: None | str | Unset = UNSET
    skill_language: SkillLanguage | Unset = UNSET
    idempotency_key: str | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        from ..models.create_session_input_schema_type_0 import CreateSessionInputSchemaType0  # noqa: PLC0415

        prompt = self.prompt

        max_duration_secs = self.max_duration_secs

        recording = self.recording

        stealth_input = self.stealth_input

        schema: dict[str, Any] | None | Unset
        if isinstance(self.schema, Unset):
            schema = UNSET
        elif isinstance(self.schema, CreateSessionInputSchemaType0):
            schema = self.schema.to_dict()
        else:
            schema = self.schema

        app: None | str | Unset
        if isinstance(self.app, Unset):
            app = UNSET
        else:
            app = self.app

        secrets: list[str] | Unset = UNSET
        if not isinstance(self.secrets, Unset):
            secrets = self.secrets

        model: None | str | Unset
        if isinstance(self.model, Unset):
            model = UNSET
        else:
            model = self.model

        skill_language: str | Unset = UNSET
        if not isinstance(self.skill_language, Unset):
            skill_language = self.skill_language.value

        idempotency_key = self.idempotency_key

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "prompt": prompt,
            }
        )
        if max_duration_secs is not UNSET:
            field_dict["maxDurationSecs"] = max_duration_secs
        if recording is not UNSET:
            field_dict["recording"] = recording
        if stealth_input is not UNSET:
            field_dict["stealthInput"] = stealth_input
        if schema is not UNSET:
            field_dict["schema"] = schema
        if app is not UNSET:
            field_dict["app"] = app
        if secrets is not UNSET:
            field_dict["secrets"] = secrets
        if model is not UNSET:
            field_dict["model"] = model
        if skill_language is not UNSET:
            field_dict["skillLanguage"] = skill_language
        if idempotency_key is not UNSET:
            field_dict["idempotencyKey"] = idempotency_key

        return field_dict

    @classmethod
    def from_dict(cls: type[T], src_dict: Mapping[str, Any]) -> T:
        from ..models.create_session_input_schema_type_0 import CreateSessionInputSchemaType0  # noqa: PLC0415

        d = dict(src_dict)
        prompt = d.pop("prompt")

        max_duration_secs = d.pop("maxDurationSecs", UNSET)

        recording = d.pop("recording", UNSET)

        stealth_input = d.pop("stealthInput", UNSET)

        def _parse_schema(data: object) -> CreateSessionInputSchemaType0 | None | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            try:
                if not isinstance(data, dict):
                    raise TypeError()
                schema_type_0 = CreateSessionInputSchemaType0.from_dict(data)

                return schema_type_0
            except (TypeError, ValueError, AttributeError, KeyError):
                pass
            return cast(CreateSessionInputSchemaType0 | None | Unset, data)

        schema = _parse_schema(d.pop("schema", UNSET))

        def _parse_app(data: object) -> None | str | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            return cast(None | str | Unset, data)

        app = _parse_app(d.pop("app", UNSET))

        secrets = cast(list[str], d.pop("secrets", UNSET))

        def _parse_model(data: object) -> None | str | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            return cast(None | str | Unset, data)

        model = _parse_model(d.pop("model", UNSET))

        _skill_language = d.pop("skillLanguage", UNSET)
        skill_language: SkillLanguage | Unset
        if isinstance(_skill_language, Unset):
            skill_language = UNSET
        else:
            skill_language = SkillLanguage(_skill_language)

        idempotency_key = d.pop("idempotencyKey", UNSET)

        create_session_input = cls(
            prompt=prompt,
            max_duration_secs=max_duration_secs,
            recording=recording,
            stealth_input=stealth_input,
            schema=schema,
            app=app,
            secrets=secrets,
            model=model,
            skill_language=skill_language,
            idempotency_key=idempotency_key,
        )

        create_session_input.additional_properties = d
        return create_session_input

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
