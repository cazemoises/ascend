#!/bin/sh
# C# for the judge, in two steps so a submission is compiled only once:
#
#   csharp-run build solution.cs          leaves solution.dll
#   csharp-run exec solution.dll < input.txt
#   csharp-run solution.cs < input.txt    both; used to test the image
#
# Calls the compiler directly: `dotnet build`/`dotnet run` start MSBuild and
# NuGet, much slower.
set -eu
home=/opt/csharp

build() {
  src=$1
  # Challenges with a hidden harness start in it, even if the student also
  # wrote a Main of their own.
  main=
  if grep -q '^class Runner' "$src"; then main=-main:Runner; fi
  if ! dotnet exec --runtimeconfig "$home/runtimeconfig.json" "$home/roslyn/csc.dll" \
    -nologo -noconfig -nostdlib+ -warn:0 -optimize+ -debug:embedded -utf8output \
    "@$home/refs.rsp" $main "-out:${src%.cs}.dll" "$home/Globals.cs" "$src" >build.log 2>&1 </dev/null; then
    cat build.log >&2
    exit 1
  fi
}

case $1 in
  build) build "$2" ;;
  exec) exec dotnet exec --runtimeconfig "$home/runtimeconfig.json" "$2" ;;
  *)
    build "$1"
    exec dotnet exec --runtimeconfig "$home/runtimeconfig.json" "${1%.cs}.dll"
    ;;
esac
