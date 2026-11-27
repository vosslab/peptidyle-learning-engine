"""Contract checks for PLE-owned stock WeBWorK renderer packaging."""

import pathlib

import local_stack_control.renderer
import local_stack_control.models


REPO_ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTAINERFILE = REPO_ROOT / "containers" / "Containerfile.webwork_renderer"
CONTAINER_CONTEXT = REPO_ROOT / "containers"
PROBE = REPO_ROOT / "containers" / "webwork" / "probe_render_api.sh"
COMPOSE = REPO_ROOT / "containers" / "compose.yaml"
RENDER_APP_CONFIG = REPO_ROOT / "containers" / "webwork" / "render_app.conf"


class RecordingRunner:
	"""Capture an image build without invoking Podman."""

	def __init__(self) -> None:
		self.argv: list[str] | None = None
		self.cwd: pathlib.Path | None = None
		self.stream_calls: list[list[str]] = []

	def stream(
		self,
		argv: list[str],
		environment: dict[str, str],
		cwd: pathlib.Path,
	) -> int:
		self.stream_calls.append(argv)
		self.argv = argv
		self.cwd = cwd
		return 0


class LocalBuildRunner(RecordingRunner):
	"""Simulate image inspection after a local build."""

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
def test_containerfile_fetches_the_pinned_upstream_renderer_and_pg() -> None:
	"""The local image always starts from the reviewed upstream source pair."""
	content = CONTAINERFILE.read_text(encoding="utf-8")
	assert "1134ffbbf5e656148e579f424f70bcd9f1d15936" in content
	assert "4b3e564cf4e5a36807ca5a341734f8d604e8b77d" in content
	assert "GIT_TERMINAL_PROMPT=0" in content
	assert "FROM ubuntu:24.04" in content
	assert "setup_24.x" in content
	assert "COPY webwork/render_app.conf /usr/app/render_app.conf" in content
	assert "/usr/app/tmp/hypnotoad.pid" in RENDER_APP_CONFIG.read_text(encoding="utf-8")
	assert 'USER 10001:10001' in content


#============================================
def test_local_renderer_build_uses_ple_owned_containerfile() -> None:
	"""Building the default cannot read a sibling renderer checkout."""
	runner = RecordingRunner()
	local_stack_control.renderer.build_local_renderer(
		runner, REPO_ROOT, local_stack_control.renderer.LOCAL_RENDERER_REFERENCE, {}
	)
	assert runner.argv == [
		"podman", "build", "--tag", local_stack_control.renderer.LOCAL_RENDERER_REFERENCE,
		"--file", str(CONTAINERFILE), str(CONTAINER_CONTEXT),
	]
	assert runner.cwd == REPO_ROOT


#============================================
def test_build_mode_rebuilds_the_mutable_default_renderer_tag() -> None:
	"""An explicit local build never reuses a stale default renderer image."""
	runner = LocalBuildRunner()
	oci_id = local_stack_control.renderer.ensure_renderer_oci_id(
		runner, REPO_ROOT, local_stack_control.renderer.LOCAL_RENDERER_REFERENCE, {}, True
	)
	assert runner.stream_calls == [[
		"podman", "build", "--tag", local_stack_control.renderer.LOCAL_RENDERER_REFERENCE,
		"--file", str(CONTAINERFILE), str(CONTAINER_CONTEXT),
	]]
	assert oci_id == "sha256:" + "a" * 64


#============================================
def test_probe_exercises_stock_static_render_and_private_jwt_envelope() -> None:
	"""The lifecycle proof covers renderer behavior without PLE projection."""
	content = PROBE.read_text(encoding="utf-8")
	assert "outputFormat=static" in content
	assert "submitAnswers=1" in content
	assert "qw(problem session answer)" in content
	assert "ple_embed" not in content
	assert "pleOrigin" not in content
	assert "pleAssetBase" not in content
	assert 'temporary_directory=/usr/app/tmp' in content


#============================================
def test_stock_renderer_uses_its_absolute_default_form_url() -> None:
	"""Stock rejects the old relative formURL override during startup."""
	content = COMPOSE.read_text(encoding="utf-8")
	service = content.split("  webwork-renderer:\n", 1)[1].split("\nvolumes:", 1)[0]
	assert "SITE_HOST: http://webwork-renderer:3000" in service
	assert "formURL: http://webwork-renderer:3000/render-api" in service
