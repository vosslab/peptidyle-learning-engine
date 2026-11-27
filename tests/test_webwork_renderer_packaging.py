"""Contract checks for PLE-owned stock WeBWorK renderer packaging."""

import pathlib

import local_stack_control.renderer
import local_stack_control.models


REPO_ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTAINERFILE = REPO_ROOT / "containers" / "Containerfile.webwork_renderer"
CONTAINER_CONTEXT = REPO_ROOT / "containers"
COMPOSE = REPO_ROOT / "containers" / "compose.yaml"


class LocalBuildRunner:
	"""Capture a local build and simulate its image inspection."""

	def __init__(self) -> None:
		self.stream_calls: list[tuple[list[str], pathlib.Path]] = []

	def stream(
		self,
		argv: list[str],
		environment: dict[str, str],
		cwd: pathlib.Path,
	) -> int:
		self.stream_calls.append((argv, cwd))
		return 0

	def run(
		self,
		argv: list[str],
		environment: dict[str, str],
		cwd: pathlib.Path,
	) -> local_stack_control.models.CommandResult:
		assert argv[:3] == ["podman", "image", "inspect"]
		return local_stack_control.models.CommandResult(
			argv=tuple(argv), returncode=0,
			stdout="sha256:" + "a" * 64 + "\n", stderr="",
		)


#============================================
def test_explicit_local_renderer_rebuild_uses_only_the_ple_context() -> None:
	"""An explicit build rebuilds the mutable tag from PLE's own context."""
	runner = LocalBuildRunner()
	oci_id = local_stack_control.renderer.ensure_renderer_oci_id(
		runner, REPO_ROOT, local_stack_control.renderer.LOCAL_RENDERER_REFERENCE, {}, True
	)
	assert runner.stream_calls == [(
		[
			"podman", "build", "--tag", local_stack_control.renderer.LOCAL_RENDERER_REFERENCE,
			"--file", str(CONTAINERFILE), str(CONTAINER_CONTEXT),
		],
		REPO_ROOT,
	)]
	assert oci_id == "sha256:" + "a" * 64


#============================================
def test_stock_renderer_uses_its_absolute_default_form_url() -> None:
	"""Stock rejects the old relative formURL override during startup."""
	content = COMPOSE.read_text(encoding="utf-8")
	service = content.split("  webwork-renderer:\n", 1)[1].split("\nvolumes:", 1)[0]
	assert "SITE_HOST: http://webwork-renderer:3000" in service
	assert "formURL: http://webwork-renderer:3000/render-api" in service
