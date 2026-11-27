"""Platform-neutral placement checks for the Browser Suite control socket."""

import pathlib

import local_stack_control.browser_suite_developer


#============================================
def test_socket_directory_base_keeps_macos_private_temp_layout() -> None:
	"""macOS uses its existing short private temporary root."""
	assert local_stack_control.browser_suite_developer._socket_directory_base("darwin") == pathlib.Path("/private/tmp")


#============================================
def test_socket_directory_base_uses_linux_standard_temp_layout() -> None:
	"""Linux uses its portable short temporary root without configuration."""
	expected_root = pathlib.Path("/tmp")  # nosec B108 - Only a path comparison.
	assert local_stack_control.browser_suite_developer._socket_directory_base("linux") == expected_root
