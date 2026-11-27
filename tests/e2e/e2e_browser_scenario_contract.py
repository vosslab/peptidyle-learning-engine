"""Closed, scenario-registry policy for disposable production browser scenarios."""

import dataclasses
import re
from collections.abc import Iterable, Sequence

NAMESPACE_PATTERN = re.compile(r"^bs1-[0-9a-f]{12}-[a-z][a-z0-9_]{0,31}$")
SCENARIO_PATTERN = re.compile(r"^[a-z][a-z0-9_]{0,31}$")
BASELINE_ALIASES = frozenset(
	{
		"seeded_accounts",
		"base_course",
		"genetics_practice_course",
		"mary_completed_assignment_attempt",
		"jack_open_assignment_attempt",
		"published_peptide_assignment",
	}
)
PERSONAS = frozenset(
	{
		"elena_instructor",
		"priya_instructor",
		"mary_student",
		"jack_student",
		"avery_student",
		"morgan_sysadmin",
	}
)
RESOURCE_KINDS = frozenset(
	{
		"assignment",
		"assessment",
		"blueprint",
		"course",
		"grade_scheme",
		"invitation",
		"passkey",
		"question",
		"question_pool",
		"qti_import",
		"response",
		"teaching_invitation",
	}
)
SEED_STATE_TRANSITIONS = frozenset()


class ScenarioContractError(ValueError):
	"""A browser scenario request does not fit the checked-in policy."""


@dataclasses.dataclass(frozen=True)
class ScenarioContract:
	"""One UI-first journey; supporting modules provide facts and this module provides policy."""

	scenario_id: str
	spec_path: str
	personas: tuple[str, ...]
	baseline_reads: tuple[str, ...]
	ui_creates: tuple[str, ...]
	visible_observation: str
	seed_state_transitions: tuple[str, ...] = ()


def scenario_contracts() -> tuple[ScenarioContract, ...]:
	"""Return the deterministic explicit scenario registry without an import cycle."""
	from e2e_browser_scenario_registry import contracts

	return contracts()


def require_contract(
	scenario_id: str,
	contracts: Sequence[ScenarioContract] | None = None,
) -> ScenarioContract:
	"""Find one checked-in scenario after validating its complete registry."""
	registry = _registry(contracts)
	for contract in registry:
		if contract.scenario_id == scenario_id:
			return contract
	raise ScenarioContractError("browser suite scenario is unsupported")


def validate_contract(contract: ScenarioContract) -> None:
	"""Validate one complete scenario without inspecting runtime resources."""
	_validate_identifier(contract.scenario_id)
	_validate_spec_path(contract.spec_path)
	_validate_closed_values("persona", contract.personas, PERSONAS)
	_validate_closed_values("baseline alias", contract.baseline_reads, BASELINE_ALIASES)
	_validate_closed_values("resource kind", contract.ui_creates, RESOURCE_KINDS, allow_empty=True)
	_validate_visible_observation(contract.visible_observation)
	_validate_seed_state_transitions(contract.seed_state_transitions)


def validate_registry(
	contracts: Iterable[ScenarioContract] | None = None,
) -> None:
	"""Validate the executable scenario registry."""
	registry = tuple(scenario_contracts() if contracts is None else contracts)
	if not registry:
		raise ScenarioContractError("browser scenario registry is empty")
	seen_ids: set[str] = set()
	seen_specs: set[str] = set()
	for contract in registry:
		_validate_registry_entry(contract, seen_ids, seen_specs)


def namespace_for(scenario_id: str, entropy: str) -> str:
	"""Create a public-safe scenario namespace from owner-generated entropy."""
	if re.fullmatch(r"[0-9a-f]{12}", entropy) is None:
		raise ScenarioContractError("browser scenario namespace entropy is invalid")
	result = f"bs1-{entropy}-{scenario_id}"
	if NAMESPACE_PATTERN.fullmatch(result) is None:
		raise ScenarioContractError("browser scenario namespace is invalid")
	return result


def _registry(
	contracts: Sequence[ScenarioContract] | None,
) -> tuple[ScenarioContract, ...]:
	registry = scenario_contracts() if contracts is None else tuple(contracts)
	validate_registry(registry)
	return registry


def _validate_identifier(scenario_id: str) -> None:
	if SCENARIO_PATTERN.fullmatch(scenario_id) is None:
		raise ScenarioContractError("browser scenario id is invalid")


def _validate_spec_path(spec_path: str) -> None:
	if not spec_path.startswith("tests/playwright/e2e/"):
		raise ScenarioContractError("browser scenario spec path is invalid")
	if not spec_path.endswith(".spec.ts"):
		raise ScenarioContractError("browser scenario spec path is invalid")


def _validate_visible_observation(value: str) -> None:
	if not value.strip() or not value.isascii():
		raise ScenarioContractError("browser scenario visible observation is invalid")


def _validate_seed_state_transitions(values: tuple[str, ...]) -> None:
	if len(values) != len(set(values)):
		raise ScenarioContractError(
			"browser scenario seed state transitions are invalid"
		)
	if not set(values).issubset(SEED_STATE_TRANSITIONS):
		raise ScenarioContractError(
			"browser scenario seed state transitions are invalid"
		)


def _validate_registry_entry(
	contract: ScenarioContract,
	seen_ids: set[str],
	seen_specs: set[str],
) -> None:
	if contract.scenario_id in seen_ids:
		raise ScenarioContractError("browser scenario ids must be unique")
	if contract.spec_path in seen_specs:
		raise ScenarioContractError("browser scenario spec paths must be unique")
	seen_ids.add(contract.scenario_id)
	seen_specs.add(contract.spec_path)
	validate_contract(contract)


def _validate_closed_values(
	name: str,
	values: tuple[str, ...],
	allowed: frozenset[str],
	allow_empty: bool = False,
) -> None:
	if (not allow_empty and not values) or len(values) != len(set(values)):
		raise ScenarioContractError(f"browser scenario {name} values are invalid")
	if not set(values).issubset(allowed):
		raise ScenarioContractError(f"browser scenario {name} values are invalid")
