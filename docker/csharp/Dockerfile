# Sandbox image for C# challenges. The SDK image is ~700MB and most of it is
# MSBuild/NuGet, which the judge doesn't use: only the compiler and the
# reference assemblies are copied over the much smaller runtime image.
FROM mcr.microsoft.com/dotnet/sdk:10.0-alpine AS sdk
RUN set -eux; \
    root=$(dirname "$(readlink -f "$(command -v dotnet)")"); \
    mkdir -p /opt/csharp; \
    cp -r "$root"/sdk/*/Roslyn/bincore /opt/csharp/roslyn; \
    cp -r "$root"/packs/Microsoft.NETCore.App.Ref/*/ref/net10.0 /opt/csharp/ref; \
    for dll in /opt/csharp/ref/*.dll; do echo "-r:$dll"; done > /opt/csharp/refs.rsp

FROM mcr.microsoft.com/dotnet/runtime:10.0-alpine
ENV DOTNET_EnableDiagnostics=0 DOTNET_TieredPGO=0 DOTNET_gcConcurrent=0
COPY --from=sdk /opt/csharp /opt/csharp
COPY docker/csharp/Globals.cs docker/csharp/runtimeconfig.json /opt/csharp/
COPY docker/csharp/run.sh /usr/local/bin/csharp-run
COPY docker/csharp/smoke.cs /tmp/smoke.cs
RUN set -eu; chmod 755 /usr/local/bin/csharp-run; cd /tmp; \
    printf '1.5\n2\n' > in.txt; \
    out=$(csharp-run smoke.cs < in.txt); \
    test "$out" = "3.0 4.0 é"; \
    rm -f smoke.* in.txt build.log
