#!/usr/bin/env bash
# Installs on a jahia/jahia-ee:8.2.3.7 container what the Cypress suite needs, then the module jar:
#   JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=<password> tests/ci/provision.sh target/search-and-replace-<version>.jar
# The image ships app-shell 3.3.0 and jContent 3.6.2; the module needs app-shell 4.0 and jContent 3.8.1.
# The template set of the fixture sites, dx-base-demo-templates, and its dependencies come from Jahia's public repository;
# bootstrap3-components provides node types it requires, outside its Jahia-Depends.
set -euo pipefail

JAHIA_URL=${JAHIA_URL:-http://localhost:8080}
NEXUS=https://devtools.jahia.com/nexus/content/groups/public/org/jahia/modules
MODULES=(
    app-shell/4.0.0 jcontent/3.8.2
    grid/8.1.0 skins/8.2.0 default-skins/8.2.0 bootstrap3-core/4.3.0 bootstrap3-components/4.3.0 news/3.4.0 bookmarks/3.1.0
    topstories/3.0.0 calendar/3.2.0 rating/3.3.0 location/3.2.0 dx-base-demo-core/2.6.0 dx-base-demo-templates/4.0.0
)
jar=${1:?usage: provision.sh <module jar>}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

files=()
names=()
for module in "${MODULES[@]}"; do
    name="${module%/*}-${module#*/}.jar"
    curl -fsSL -o "$work/$name" "$NEXUS/$module/$name"
    files+=(-F "file=@$work/$name")
    names+=("\"$name\"")
done

provision() {
    curl -fsS -u "root:$SUPER_USER_PASSWORD" "$@" "$JAHIA_URL/modules/api/provisioning"
    echo
}

# One call: Jahia resolves the bundles together, and replaces the app-shell and jContent of the image
provision -F "script=[{\"installBundle\":[$(IFS=,; echo "${names[*]}")],\"autoStart\":true,\"uninstallPreviousVersion\":true}];type=application/json" "${files[@]}"
provision -F "script=[{\"installAndStartBundle\":\"$(basename "$jar")\",\"forceUpdate\":true}];type=application/json" -F "file=@$jar"

# Every bundle of the list, and the module, must be active
bundles=$(curl -fsS -u "root:$SUPER_USER_PASSWORD" "$JAHIA_URL/tools/osgi/console/bundles.json")
failed=0
for module in "${MODULES[@]}" search-and-replace/; do
    symbolic=${module%/*}
    state=$(jq -r --arg name "$symbolic" '[.data[] | select(.symbolicName == $name) | .state] | join(",")' <<<"$bundles")
    echo "$symbolic: $state"
    case "$state" in *Active*) ;; *) failed=1 ;; esac
done
exit "$failed"
