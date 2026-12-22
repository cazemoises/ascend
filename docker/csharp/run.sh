#!/bin/sh
# Compiles one C# file and runs it, with stdin going to the program.
# Usage: csharp-run solution.cs < input.txt
#
# Calls the compiler directly: `dotnet build`/`dotnet run` start MSBuild and
# NuGet, too slow for a judge that compiles once per test case.
set -eu
src=$1
bin=${src%.cs}.dll
home=/opt/csharp

# Challenges with a hidden harness start in it, even if the student also
# wrote a Main of their own.
main=
if grep -q '^class Runner' "$src"; then main=-main:Runner; fi

if ! dotnet exec --runtimeconfig "$home/runtimeconfig.json" "$home/roslyn/csc.dll" \
  -nologo -noconfig -nostdlib+ -warn:0 -optimize+ -debug:embedded -utf8output \
  "@$home/refs.rsp" $main "-out:$bin" "$home/Globals.cs" "$src" >build.log 2>&1 </dev/null; then
  cat build.log >&2
  exit 1
fi
exec dotnet exec --runtimeconfig "$home/runtimeconfig.json" "$bin"
