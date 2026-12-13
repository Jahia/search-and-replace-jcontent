#!/usr/bin/env bash
# Writes schema.graphql, which gql.tada types the queries with, from the GraphQL API of a running Jahia
# that has this module installed. Jahia answers an introspection for a signed-in user only, and refuses
# basic authentication on a request with no Origin header.
#   JAHIA_PASSWORD=<root password> scripts/update-graphql-schema.sh [jahia url]
# JAHIA_USER is root by default, and the URL http://localhost:8080.
set -euo pipefail

url=${1:-http://localhost:8080}
auth=$(printf '%s:%s' "${JAHIA_USER:-root}" "${JAHIA_PASSWORD:?set JAHIA_PASSWORD}" | base64)

yarn -s gql.tada generate-schema "$url/modules/graphql" \
  --header "Authorization: Basic $auth" \
  --header "Origin: $url" \
  --output schema.graphql
dprint fmt schema.graphql
