#!/usr/bin/env bash
# Exercises the stock renderer's opaque JSON envelope and one ordinary static
# form submission. PLE presentation and document projection are outside this
# packaging proof.
set -euo pipefail
[ "${1:-}" = "" ] || [ "$1" = "--exercise" ] || exit 2

# This is the stable one-field RadioButtons shape used by the existing
# which_hydrophobic-simple.pgml Question Source. Keeping the request minimal
# makes the renderer availability check independent of PLE presentation code.
source_text="$(printf '%s\n' 'DOCUMENT();' 'loadMacros("PGstandard.pl", "PGML.pl", "parserRadioButtons.pl");' '$choice = RadioButtons(["benzene", "water"], "benzene", labels => "ABC");' 'BEGIN_PGML' 'Which compound is hydrophobic?' '[_]{$choice}' 'END_PGML' 'ENDDOCUMENT();')"
encoded_source="$(printf '%s' "$source_text" | base64 | tr -d '\n')"
temporary_directory=/usr/app/tmp
render_response=""
grade_response=""
cleanup() {
	rm -f -- "$render_response" "$grade_response"
}
trap cleanup EXIT
render_response="$(mktemp "$temporary_directory/renderer-render.XXXXXXXXXX")"

render_request() {
	output_file="$1"
	shift
	curl --fail --silent --show-error --max-time 15 --request POST http://127.0.0.1:3000/render-api \
		--data-urlencode '_format=json' --data-urlencode 'outputFormat=static' \
		--data-urlencode "problemSource=$encoded_source" \
		--data-urlencode 'sourceFilePath=private/which_hydrophobic-simple.pgml' \
		--data-urlencode 'problemSeed=271828' --data-urlencode 'displayMode=MathJax' \
		--data-urlencode 'isInstructor=0' --data-urlencode 'showHints=0' \
		--data-urlencode 'showSolutions=0' --data-urlencode 'showCorrectAnswers=0' \
		--data-urlencode 'showSummary=0' \
		"$@" --output "$output_file"
}

validate_envelope() {
	perl -MJSON::PP -0777 -e '
		my $value = decode_json(<>);
		my @expected = qw(JWT debug flags problem_result problem_state renderedHTML resources);
		exit 1 unless ref($value) eq "HASH" && keys(%$value) == @expected;
		exit 1 if grep { !exists($value->{$_}) } @expected;
		exit 1 unless !ref($value->{renderedHTML}) && length($value->{renderedHTML});
		exit 1 unless ref($value->{problem_result}) eq "HASH";
		exit 1 unless defined($value->{problem_result}{score}) && $value->{problem_result}{score} =~ /\A(?:0|1)(?:\.0+)?\z/;
		exit 1 unless ref($value->{JWT}) eq "HASH";
		for my $key (qw(problem session answer)) {
			exit 1 unless defined($value->{JWT}{$key}) && length($value->{JWT}{$key});
		}
	' "$1"
}

render_request "$render_response"
validate_envelope "$render_response"
[ "${1:-}" = "--exercise" ] || exit 0

# B0 is the correct stock radio value at this fixed seed. A full score proves
# that the renderer graded the submitted response.
grade_response="$(mktemp "$temporary_directory/renderer-grade.XXXXXXXXXX")"
render_request "$grade_response" --data-urlencode 'submitAnswers=1' --data-urlencode 'AnSwEr0001=B0'
validate_envelope "$grade_response"
perl -MJSON::PP -0777 -e 'my $value = decode_json(<>); exit !($value->{problem_result}{score} == 1);' "$grade_response"
