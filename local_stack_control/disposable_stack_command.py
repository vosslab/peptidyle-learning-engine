"""Private adapter for closed disposable local-stack E2E owners."""

import argparse
import pathlib
import shlex
import sys

import local_stack_control.compose
import local_stack_control.disposable_stack_adapter
import local_stack_control.disposable_stack_cleanup
import local_stack_control.discovery
import local_stack_control.models
import local_stack_control.process
import local_stack_control.lifecycle
import local_stack_control.lifecycle_provision


#============================================
def parse_args(argv: list[str]) -> argparse.Namespace:
	"""Parse one intentionally small adapter action."""
	parser = argparse.ArgumentParser(
		prog="python3 -m local_stack_control.disposable_stack_command",
		description=__doc__,
	)
	actions = parser.add_subparsers(dest="action", required=True)
	compose = actions.add_parser("compose")
	compose.add_argument("--manifest", required=True, type=pathlib.Path)
	compose.add_argument("arguments", nargs=argparse.REMAINDER)
	cleanup = actions.add_parser("cleanup")
	cleanup.add_argument("--manifest", required=True, type=pathlib.Path)
	launch = actions.add_parser("launch")
	launch.add_argument("--manifest", required=True, type=pathlib.Path)
	launch.add_argument("--timeout-seconds", required=True, type=int)
	replay_installation_data = actions.add_parser("replay-installation-data")
	replay_installation_data.add_argument("--manifest", required=True, type=pathlib.Path)
	backfill_thumbnails = actions.add_parser("backfill-question-thumbnails")
	backfill_thumbnails.add_argument("--manifest", required=True, type=pathlib.Path)
	restart = actions.add_parser("restart")
	restart.add_argument("--manifest", required=True, type=pathlib.Path)
	restart.add_argument("--service", required=True)
	restart.add_argument("--timeout-seconds", required=True, type=int)
	stop_outage = actions.add_parser("stop-outage-service")
	stop_outage.add_argument("--manifest", required=True, type=pathlib.Path)
	stop_worker = actions.add_parser("stop-worker")
	stop_worker.add_argument("--manifest", required=True, type=pathlib.Path)
	replace_worker = actions.add_parser("replace-worker")
	replace_worker.add_argument("--manifest", required=True, type=pathlib.Path)
	stop_webwork_renderer = actions.add_parser("stop-webwork-renderer")
	stop_webwork_renderer.add_argument("--manifest", required=True, type=pathlib.Path)
	replace_webwork_renderer = actions.add_parser("replace-webwork-renderer")
	replace_webwork_renderer.add_argument("--manifest", required=True, type=pathlib.Path)
	stop_thumbnail_renderer = actions.add_parser("stop-question-thumbnail-renderer")
	stop_thumbnail_renderer.add_argument("--manifest", required=True, type=pathlib.Path)
	recover_thumbnail_renderer = actions.add_parser("recover-question-thumbnail-renderer")
	recover_thumbnail_renderer.add_argument("--manifest", required=True, type=pathlib.Path)
	stop_readiness_dependency = actions.add_parser("stop-readiness-dependency")
	stop_readiness_dependency.add_argument("--manifest", required=True, type=pathlib.Path)
	stop_readiness_dependency.add_argument(
		"--service", required=True, choices=local_stack_control.disposable_stack_adapter.READINESS_DEPENDENCIES
	)
	recover_readiness_dependency = actions.add_parser("recover-readiness-dependency")
	recover_readiness_dependency.add_argument("--manifest", required=True, type=pathlib.Path)
	recover_readiness_dependency.add_argument(
		"--service", required=True, choices=local_stack_control.disposable_stack_adapter.READINESS_DEPENDENCIES
	)
	evidence_logs = actions.add_parser("read-evidence-logs")
	evidence_logs.add_argument("--manifest", required=True, type=pathlib.Path)
	evidence_logs.add_argument(
		"--claim", required=True, choices=("renderer_delivery", "thumbnail_capture")
	)
	diagnostics = actions.add_parser("diagnostics")
	diagnostics.add_argument("--manifest", required=True, type=pathlib.Path)
	diagnostics.add_argument("--service", action="append", default=[])
	stop_instance = actions.add_parser("stop-instance")
	stop_instance.add_argument("--manifest", required=True, type=pathlib.Path)
	stop_instance.add_argument("--service", required=True)
	stop_instance.add_argument("--id-prefix", required=True)
	postgresql_count = actions.add_parser("postgresql-count")
	postgresql_count.add_argument("--manifest", required=True, type=pathlib.Path)
	postgresql_count.add_argument("--attempt-id", required=True)
	args = parser.parse_args(argv)
	if args.action == "compose":
		if len(args.arguments) > 0 and args.arguments[0] == "--":
			args.arguments = args.arguments[1:]
		if len(args.arguments) == 0:
			parser.error("compose requires an explicit Compose command")
	return args


#============================================
def repo_root() -> pathlib.Path:
	"""Anchor this private entry point to its repository checkout."""
	return local_stack_control.compose.repo_root_from_entrypoint(pathlib.Path(__file__))


#============================================
def print_cleanup_preview(plan: local_stack_control.models.CleanupPlan) -> None:
	"""Show non-secret cleanup scope before the adapter executes it."""
	containers = len(plan.snapshot.containers)
	volumes = len(plan.snapshot.volumes)
	networks = len(plan.snapshot.networks)
	print(
		f"Disposable cleanup: project {plan.project}; "
		f"{containers} containers, {volumes} volumes, {networks} networks"
	)
	print("Command: " + shlex.join(plan.argv))


#============================================
def require_empty_post_cleanup(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
) -> None:
	"""Require the label-derived resource set to disappear before image removal."""
	snapshot = local_stack_control.discovery.discover_snapshot(
		runner,
		disposable.target.repo_root,
		disposable.target.project,
	)
	local_stack_control.disposable_stack_cleanup.require_empty_post_cleanup_snapshot(snapshot)


#============================================
def remove_owned_project_images(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
) -> int:
	"""Remove only policy-derived project image tags after cleanup proof."""
	for image in local_stack_control.disposable_stack_cleanup.owned_project_images(disposable):
		exists = runner.run(["podman", "image", "exists", image], cwd=disposable.target.repo_root)
		if exists.returncode == 1:
			continue
		if not exists.ok():
			raise local_stack_control.models.ControllerError(
				"cannot determine whether an owned disposable image tag exists"
			)
		argv = ["podman", "image", "rm", image]
		print("Command: " + shlex.join(argv))
		result = runner.stream(argv, cwd=disposable.target.repo_root)
		if result != 0:
			return result
	return 0


#============================================
def run_diagnostics(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
	services: tuple[str, ...],
) -> int:
	"""Print bounded, redacted status and logs for the replica owner."""
	environment = local_stack_control.disposable_stack_adapter.compose_environment(disposable)
	commands = local_stack_control.disposable_stack_cleanup.diagnostic_commands(disposable, services)
	outputs: list[str] = []
	ok = True
	for argv in commands:
		result = runner.run(argv, environment, disposable.target.repo_root)
		ok = ok and result.ok()
		outputs.extend((result.stdout, result.stderr))
	private_values = local_stack_control.disposable_stack_cleanup.private_environment_values(
		disposable.target.env_file
	)
	print(local_stack_control.disposable_stack_cleanup.redact_diagnostics("\n".join(outputs), private_values))
	return 0 if ok else 1


#============================================
def print_launch_failure_evidence(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
) -> None:
	"""Print redacted service state and log tails on stderr before a failed launch is purged."""
	environment = local_stack_control.disposable_stack_adapter.compose_environment(disposable)
	private_values = local_stack_control.disposable_stack_cleanup.private_environment_values(
		disposable.target.env_file
	)
	commands = (
		local_stack_control.compose.compose_argv(disposable.target, ["ps"]),
		local_stack_control.compose.compose_argv(
			disposable.target, ["logs", "--no-color", "--tail", "60"]
		),
	)
	print("Launch failure evidence (redacted; the stack is purged next):", file=sys.stderr)
	for argv in commands:
		result = runner.run(argv, environment, disposable.target.repo_root)
		text = local_stack_control.disposable_stack_cleanup.redact_diagnostics(
			result.stdout + "\n" + result.stderr, private_values
		)
		print(text, file=sys.stderr, flush=True)


#============================================
def compose_failure_diagnostics(
	result: local_stack_control.models.CommandResult,
	private_values: tuple[str, ...],
) -> str:
	"""Return the bounded redacted receipt for one failed closed Compose call."""
	return local_stack_control.disposable_stack_cleanup.redact_diagnostics(
		"\n".join((result.stdout, result.stderr)), private_values
	)


#============================================
def write_compose_success_output(result: local_stack_control.models.CommandResult) -> None:
	"""Forward successful closed Compose output without changing its bytes."""
	sys.stdout.write(result.stdout)
	sys.stderr.write(result.stderr)


#============================================
def read_evidence_logs(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
	receipt_claim: str,
) -> int:
	"""Read the policy-selected service logs through one redacted bounded action."""
	snapshot = local_stack_control.disposable_stack_adapter.require_current_resource_capability(runner, disposable)
	argv, environment = local_stack_control.disposable_stack_cleanup.evidence_log_command(
		disposable, receipt_claim, snapshot
	)
	result = runner.run(argv, environment, disposable.target.repo_root)
	private_values = local_stack_control.disposable_stack_cleanup.private_environment_values(
		disposable.target.env_file
	)
	sys.stdout.write(
		local_stack_control.disposable_stack_cleanup.redact_evidence_logs(result.stdout, private_values)
	)
	sys.stderr.write(
		local_stack_control.disposable_stack_cleanup.redact_evidence_logs(result.stderr, private_values)
	)
	return result.returncode


#============================================
def stop_replica_instance(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
	service: str,
	id_prefix: str,
) -> int:
	"""Stop one label-resolved API replica and prove a peer remains running."""
	before = local_stack_control.discovery.discover_snapshot(
		runner,
		disposable.target.repo_root,
		disposable.target.project,
	)
	local_stack_control.disposable_stack_cleanup.require_capability_snapshot(disposable, before)
	container = local_stack_control.disposable_stack_cleanup.replica_stop_container(
		disposable,
		before,
		service,
		id_prefix,
	)
	argv = ["podman", "stop", container.id]
	print("Command: " + shlex.join(argv))
	result = runner.stream(argv, cwd=disposable.target.repo_root)
	if result != 0:
		return result
	after = local_stack_control.discovery.discover_snapshot(
		runner,
		disposable.target.repo_root,
		disposable.target.project,
	)
	before_scope = (
		tuple(sorted(item.name for item in before.volumes)),
		tuple(sorted(item.name for item in before.networks)),
	)
	after_scope = (
		tuple(sorted(item.name for item in after.volumes)),
		tuple(sorted(item.name for item in after.networks)),
	)
	if before_scope != after_scope:
		raise local_stack_control.models.ControllerError(
			"replica stop changed labelled persistent resource scope"
		)
	local_stack_control.disposable_stack_cleanup.require_replica_stopped(disposable, after, container.id)
	return 0


#============================================
def run_postgresql_count(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
	attempt_id: str,
) -> int:
	"""Run and emit only the replica profile's bounded durability counts."""
	local_stack_control.disposable_stack_adapter.require_current_resource_capability(runner, disposable)
	argv, environment, sql = local_stack_control.disposable_stack_cleanup.postgresql_count_command(
		disposable, attempt_id
	)
	result = runner.run(argv, environment, disposable.target.repo_root, sql)
	if not result.ok():
		raise local_stack_control.models.ControllerError(
			"bounded PostgreSQL count did not complete"
		)
	counts = result.stdout.strip()
	if (
		local_stack_control.disposable_stack_cleanup.POSTGRESQL_ATTEMPT_COUNT_RESULT_PATTERN.fullmatch(
			counts
		)
		is None
	):
		raise local_stack_control.models.ControllerError(
			"bounded PostgreSQL count returned an invalid result"
		)
	print(counts)
	return 0


#============================================
def webwork_renderer_service(
	disposable: local_stack_control.models.DisposableComposeTarget,
) -> str:
	"""Authorize only the browser profile's isolated renderer outage action."""
	return renderer_service(disposable, "webwork-renderer")


#============================================
def question_thumbnail_renderer_service(
	disposable: local_stack_control.models.DisposableComposeTarget,
) -> str:
	"""Authorize only the browser profile's thumbnail renderer outage action."""
	return renderer_service(disposable, "question-thumbnail-renderer")


#============================================
def renderer_service(
	disposable: local_stack_control.models.DisposableComposeTarget,
	service: str,
) -> str:
	"""Resolve one of the two fixed browser renderer lifecycle capabilities."""
	capabilities = {
		"webwork-renderer": "webwork_renderer_lifecycle",
		"question-thumbnail-renderer": "question_thumbnail_renderer_lifecycle",
	}
	if service not in capabilities:
		raise local_stack_control.models.ControllerError("renderer lifecycle service is not fixed")
	policy = local_stack_control.disposable_stack_adapter.live_demo_profile_policy(disposable)
	if (
		policy.profile is not local_stack_control.models.LiveDemoProfile.BROWSER
		or capabilities[service] not in policy.child_capabilities
	):
		raise local_stack_control.models.ControllerError("this owner cannot control the selected renderer")
	return service


#============================================
def unrelated_renderer_scope(
	snapshot: local_stack_control.models.ProjectSnapshot,
	service: str,
) -> tuple[tuple[object, ...], ...]:
	"""Compare unchanged renderer-neighbor authority without transient health."""
	return tuple(sorted(
		(
			item.id, item.names, item.project, item.service, item.running,
			item.image, item.ports, item.capability_digest, item.image_id, item.owner,
		)
		for item in snapshot.containers if item.service != service
	))


#============================================
def change_webwork_renderer(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
	replace: bool,
) -> str:
	"""Stop or recover only the WeBWorK renderer and prove closed scope."""
	return change_fixed_renderer(runner, disposable, webwork_renderer_service(disposable), replace)


#============================================
def change_question_thumbnail_renderer(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
	recover: bool,
) -> str:
	"""Stop or recover only the thumbnail renderer and prove closed scope."""
	return change_fixed_renderer(
		runner, disposable, question_thumbnail_renderer_service(disposable), recover
	)


#============================================
def change_fixed_renderer(
	runner: local_stack_control.process.CommandRunner,
	disposable: local_stack_control.models.DisposableComposeTarget,
	service: str,
	recover: bool,
) -> str:
	"""Change one authorized renderer while proving persistent and neighbor scope."""
	before = local_stack_control.disposable_stack_adapter.require_current_resource_capability(runner, disposable)
	selected = tuple(item for item in before.containers if item.service == service)
	if len(selected) != 1 or selected[0].running == recover:
		raise local_stack_control.models.ControllerError("renderer lifecycle precondition is invalid")
	# Starting the stopped renderer instance is the only recovery that preserves
	# the running API, gateway, and worker instances.  Compose recreation may
	# cascade through their dependency graph even with ``--no-deps``.
	argv = (
		["podman", "start", selected[0].id]
		if recover
		else local_stack_control.compose.compose_argv(disposable.target, ["stop", service])
	)
	if runner.stream(
		argv,
		local_stack_control.disposable_stack_adapter.compose_environment(disposable),
		disposable.target.repo_root,
	) != 0:
		raise local_stack_control.models.ControllerError("renderer lifecycle command failed")
	after = local_stack_control.disposable_stack_adapter.require_current_resource_capability(runner, disposable)
	changed = tuple(item for item in after.containers if item.service == service)
	if (
		local_stack_control.disposable_stack_cleanup.persistent_scope(before)
		!= local_stack_control.disposable_stack_cleanup.persistent_scope(after)
		or unrelated_renderer_scope(before, service) != unrelated_renderer_scope(after, service)
		or len(changed) != 1
		or changed[0].running != recover
		or changed[0].id != selected[0].id
	):
		raise local_stack_control.models.ControllerError("renderer lifecycle violated its closed scope")
	return service


#============================================
def main() -> None:
	"""Run a closed Compose call or one exact disposable cleanup."""
	args = parse_args(sys.argv[1:])
	try:
		runner = local_stack_control.process.SubprocessRunner()
		root = repo_root()
		# The owned caller passes a non-secret manifest locator.  Runtime YAML
		# locates private files beneath its current private workspace.
		manifest = local_stack_control.disposable_stack_adapter.load_manifest(root, args.manifest)
		disposable = local_stack_control.disposable_stack_adapter.disposable_target(runner, root, manifest)
		if args.action == "compose":
			local_stack_control.disposable_stack_adapter.require_mutating_capability(runner, disposable)
			argv, environment = local_stack_control.disposable_stack_cleanup.compose_command(
				disposable,
				args.arguments,
			)
			result = runner.run(argv, environment, root)
			if result.ok():
				write_compose_success_output(result)
			else:
				private_values = local_stack_control.disposable_stack_cleanup.private_environment_values(
					disposable.target.env_file
				)
				diagnostic = compose_failure_diagnostics(result, private_values)
				if diagnostic != "":
					print(diagnostic, file=sys.stderr)
			raise SystemExit(result.returncode)
		if args.action == "launch":
			local_stack_control.disposable_stack_adapter.require_mutating_capability(runner, disposable)
			try:
				result = local_stack_control.lifecycle.start_lifecycle(
					disposable,
					runner,
					root,
					local_stack_control.disposable_stack_adapter.lifecycle_options(
						disposable, args.timeout_seconds,
					),
				)
			except local_stack_control.models.ControllerError:
				# The supervisor purges the stack after a failed launch, so the
				# service state and log tails must reach the log before that.
				print_launch_failure_evidence(runner, disposable)
				raise
			print(f"Disposable stack ready: {result.gateway_url}")
			raise SystemExit(0)
		if args.action == "replay-installation-data":
			local_stack_control.disposable_stack_adapter.require_mutating_capability(runner, disposable)
			local_stack_control.disposable_stack_adapter.require_browser_profile(disposable)
			local_stack_control.lifecycle.provision_ready_installation_data(
				disposable, runner
			)
			print("Disposable installation data: provisioned")
			raise SystemExit(0)
		if args.action == "backfill-question-thumbnails":
			local_stack_control.disposable_stack_adapter.require_mutating_capability(runner, disposable)
			local_stack_control.disposable_stack_adapter.require_browser_profile(disposable)
			local_stack_control.lifecycle_provision.backfill_question_thumbnails(disposable, runner)
			print("Disposable Question thumbnails: backfilled")
			raise SystemExit(0)
		if args.action == "restart":
			local_stack_control.disposable_stack_adapter.require_mutating_capability(runner, disposable)
			if args.service != local_stack_control.disposable_stack_adapter.outage_service(disposable):
				raise local_stack_control.models.ControllerError(
					"disposable restart is limited to its declared outage service"
				)
			result = local_stack_control.lifecycle.restart_lifecycle(
				disposable,
				runner,
				root,
				args.service,
				local_stack_control.disposable_stack_adapter.restart_options(
					disposable, args.timeout_seconds
				),
			)
			print(f"Disposable stack ready: {result.gateway_url}")
			raise SystemExit(0)
		if args.action == "stop-outage-service":
			completed = local_stack_control.disposable_stack_cleanup.stop_declared_outage_service(runner, disposable)
			print(f"Disposable outage stopped: {completed.service}")
			raise SystemExit(0)
		if args.action == "stop-worker":
			completed = local_stack_control.disposable_stack_adapter.stop_worker_service(runner, disposable)
			print(f"Disposable worker stopped: {completed.service}")
			raise SystemExit(0)
		if args.action == "replace-worker":
			completed = local_stack_control.disposable_stack_adapter.replace_worker_service(runner, disposable)
			print(f"Disposable worker replaced: {completed.service}")
			raise SystemExit(0)
		if args.action == "stop-webwork-renderer":
			print(f"Disposable WeBWorK renderer stopped: {change_webwork_renderer(runner, disposable, False)}")
			raise SystemExit(0)
		if args.action == "replace-webwork-renderer":
			print(f"Disposable WeBWorK renderer replaced: {change_webwork_renderer(runner, disposable, True)}")
			raise SystemExit(0)
		if args.action == "stop-question-thumbnail-renderer":
			print(
				"Disposable Question thumbnail renderer stopped: "
				+ change_question_thumbnail_renderer(runner, disposable, False)
			)
			raise SystemExit(0)
		if args.action == "recover-question-thumbnail-renderer":
			print(
				"Disposable Question thumbnail renderer recovered: "
				+ change_question_thumbnail_renderer(runner, disposable, True)
			)
			raise SystemExit(0)
		if args.action == "stop-readiness-dependency":
			completed = local_stack_control.disposable_stack_adapter.stop_readiness_dependency(
				runner, disposable, args.service
			)
			print(f"Disposable readiness dependency stopped: {completed.service}")
			raise SystemExit(0)
		if args.action == "recover-readiness-dependency":
			completed = local_stack_control.disposable_stack_adapter.recover_readiness_dependency(
				runner, disposable, args.service
			)
			print(f"Disposable readiness dependency recovered: {completed.service}")
			raise SystemExit(0)
		if args.action == "read-evidence-logs":
			result = read_evidence_logs(runner, disposable, args.claim)
			raise SystemExit(result)
		if args.action == "diagnostics":
			result = run_diagnostics(runner, disposable, tuple(args.service))
			raise SystemExit(result)
		if args.action == "stop-instance":
			local_stack_control.disposable_stack_adapter.require_mutating_capability(runner, disposable)
			result = stop_replica_instance(
				runner,
				disposable,
				args.service,
				args.id_prefix,
			)
			raise SystemExit(result)
		if args.action == "postgresql-count":
			result = run_postgresql_count(
				runner,
				disposable,
				args.attempt_id,
			)
			raise SystemExit(result)
		before = local_stack_control.disposable_stack_adapter.require_mutating_capability(runner, disposable)
		if len(before.containers) + len(before.volumes) + len(before.networks) == 0:
			print(f"Disposable cleanup: project {disposable.target.project} is already empty")
			result = remove_owned_project_images(runner, disposable)
			raise SystemExit(result)
		plan = local_stack_control.disposable_stack_cleanup.cleanup_plan(runner, disposable)
		print_cleanup_preview(plan)
		environment = local_stack_control.disposable_stack_adapter.compose_environment(disposable)
		result = runner.stream(list(plan.argv), environment, root)
		if result != 0:
			raise SystemExit(result)
		require_empty_post_cleanup(runner, disposable)
		result = remove_owned_project_images(runner, disposable)
		raise SystemExit(result)
	except local_stack_control.models.ControllerError as error:
		print(f"ERROR: {error}", file=sys.stderr)
		raise SystemExit(2) from error


if __name__ == "__main__":
	main()
