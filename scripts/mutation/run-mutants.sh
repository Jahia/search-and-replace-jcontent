#!/usr/bin/env bash
# Mutation check of the security and selection guards: each mutant disables one guard, the module is
# rebuilt and deployed, and the Cypress spec that covers the guard must FAIL. A mutant whose spec
# passes is a guard no test reaches. The original source is restored after each mutant.
#
# Usage (from the module root, with a local Jahia running the module):
#   JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=root1234 scripts/mutation/run-mutants.sh
# Extra Cypress env (CYPRESS_SNR_TEMPLATE_SET...) is passed through.
# ONLY="name1 name2" runs those mutants only. The jContent specs (ui-*.spec.ts) are never used to
# kill a mutant: they can fail for a reason of their own (a licence seat), which would hide a survivor.
#
# Equivalent mutant, not listed: dropping the system-namespace check in TextFields#isEditableName
# survives this suite because j:tagList, the system property it seeds, is refused by its tag
# selector too; the name check is defence in depth for system properties edited as small text.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
JAVA="$ROOT/src/main/java/org/jahia/modules/searchandreplace"
: "${JAHIA_URL:?set JAHIA_URL}" "${SUPER_USER_PASSWORD:?set SUPER_USER_PASSWORD}"

deploy() {
  (cd "$ROOT" && mvn -q clean install -o -DskipTests >/dev/null)
  local jar
  jar=$(ls "$ROOT"/target/search-and-replace-*.jar | grep -v -- '-sources\.jar$' | head -1)
  curl -sf -u "root:$SUPER_USER_PASSWORD" \
    -F "script=[{\"installAndStartBundle\":\"$(basename "$jar")\",\"forceUpdate\":true}];type=application/json" \
    -F "file=@$jar" "$JAHIA_URL/modules/api/provisioning" >/dev/null
  sleep 5
}

survivors=0

# run_mutant <name> <file> <spec that must fail> <perl substitution>
run_mutant() {
  local name="$1" file="$2" spec="$3" subst="$4"
  if [ -n "${ONLY:-}" ] && [[ " $ONLY " != *" $name "* ]]; then return; fi
  cp "$file" "$file.orig"
  trap 'mv "$file.orig" "$file"' EXIT
  perl -pi -e "$subst" "$file"
  if cmp -s "$file" "$file.orig"; then
    echo "NOT FOUND  $name: the pattern no longer matches $file - update this script"
    survivors=$((survivors + 1))
  else
    deploy
    if (cd "$ROOT/tests" && npx cypress run --browser electron --spec "cypress/e2e/$spec" >/dev/null 2>&1); then
      echo "SURVIVED   $name ($spec passed)"; survivors=$((survivors + 1))
    else
      echo "KILLED     $name ($spec failed)"
    fi
  fi
  mv "$file.orig" "$file"
  trap - EXIT
}

run_mutant permission-check-dropped "$JAVA/graphql/SiteAccess.java" authorization.spec.ts \
  's/ \|\| !site\.hasPermission\(PERMISSION\)//'
run_mutant node-type-properties-unchecked "$JAVA/graphql/SearchAndReplaceQueries.java" authorization.spec.ts \
  's/^\s*SiteAccess\.requirePermission\(session, validatedSiteKey\);$// if /getNodeTypeProperties\(/ .. /requirePermission/'
run_mutant site-bound-dropped "$JAVA/graphql/SearchAndReplaceMutations.java" authorization.spec.ts \
  's/!node\.getPath\(\)\.startsWith\("\/sites\/" \+ siteKey \+ "\/"\) \|\|/false ||/'
run_mutant translation-node-accepted "$JAVA/graphql/SearchAndReplaceMutations.java" replace-scope.spec.ts \
  's/ \|\| node\.isNodeType\(Constants\.JAHIANT_TRANSLATION\)//'
run_mutant unselected-properties-replaced "$JAVA/graphql/SearchAndReplaceMutations.java" replace-scope.spec.ts \
  's/ReplaceEngine\.apply\(node, entry\.getValue\(\), request, true\)/ReplaceEngine.apply(node, java.util.Arrays.asList("jcr:title", "jcr:description", "text"), request, true)/'
run_mutant rich-text-as-plain "$JAVA/service/TextFields.java" replace-scope.spec.ts \
  's/return Kind\.HTML;/return Kind.PLAIN;/'
run_mutant type-check-dropped "$JAVA/service/TextFields.java" replace-text-fields.spec.ts \
  's/\|\| definition\.getRequiredType\(\) != PropertyType\.STRING/|| false/'
run_mutant protected-check-dropped "$JAVA/service/TextFields.java" replace-text-fields.spec.ts \
  's/\|\| definition\.isProtected\(\)/|| false/'
run_mutant hidden-check-dropped "$JAVA/service/TextFields.java" replace-text-fields.spec.ts \
  's/\|\| definition\.isHidden\(\)/|| false/'
run_mutant residual-check-dropped "$JAVA/service/TextFields.java" replace-text-fields.spec.ts \
  's/\|\| "\*"\.equals\(definition\.getName\(\)\)/|| false/'
run_mutant value-constraint-check-dropped "$JAVA/service/TextFields.java" replace-text-fields.spec.ts \
  's/if \(constraints != null && constraints\.length > 0\)/if (false)/'
run_mutant any-selector-as-text "$JAVA/service/TextFields.java" replace-text-fields.spec.ts \
  's/^(\s*)default:$/$1default: if (true) return Kind.PLAIN;/'
run_mutant request-language-ignored "$JAVA/graphql/SearchAndReplaceMutations.java" replace-selected-only.spec.ts \
  's/SiteAccess\.openEditSession\(normalizedLanguage\)/SiteAccess.openEditSession("en")/'
# An identity set keeps each name sent, so a pair named twice is replaced twice
run_mutant pair-named-twice-replaced-twice "$JAVA/graphql/InputValidation.java" replace-selected-only.spec.ts \
  's/new LinkedHashSet<>\(\)\)\.add\(name\)/java.util.Collections.<String>newSetFromMap(new java.util.IdentityHashMap<String, Boolean>())).add(name)/'

run_mutant offset-unbounded "$JAVA/graphql/InputValidation.java" search-and-batch.spec.ts \
  's/if \(offset > MAX_OFFSET\)/if (false)/'
run_mutant batch-cap-dropped "$JAVA/graphql/InputValidation.java" search-and-batch.spec.ts \
  's/if \(byNode\.size\(\) > MAX_NODES_PER_REPLACE\)/if (false)/'
run_mutant failed-node-kept "$JAVA/graphql/SearchAndReplaceMutations.java" search-and-batch.spec.ts \
  's/^\s*discardChanges\(session\);$//'
run_mutant deep-search-always "$JAVA/graphql/SearchAndReplaceQueries.java" search-and-batch.spec.ts \
  's/ && Boolean\.TRUE\.equals\(deepSearch\)//'
run_mutant regex-without-deadline "$JAVA/service/TextReplacer.java" search-and-batch.spec.ts \
  's/matcher\(new DeadlineCharSequence\(text, deadline\)\)/matcher(text)/'
run_mutant regex-time-per-value-only "$JAVA/service/ReplaceEngine.java" search-and-batch.spec.ts \
  's/request\.regexBudget\)/new TextReplacer.RegexBudget())/'
run_mutant length-unbounded "$JAVA/service/TextReplacer.java" search-and-batch.spec.ts \
  's/if \(result\.length\(\) > maxLength\)/if (false)/'
run_mutant hidden-properties-listed "$JAVA/graphql/SearchAndReplaceQueries.java" replace-scope.spec.ts \
  's/ \|\| isHidden\(sourceNode, ownerNode, propName\)//'
run_mutant system-name-not-listed "$JAVA/graphql/SearchAndReplaceQueries.java" replace-scope.spec.ts \
  's/contains\(node\.getName\(\), run\.term, run\.mode\)\) \{/false) {/'
run_mutant referrers-not-listed "$JAVA/graphql/SearchAndReplaceQueries.java" replace-scope.spec.ts \
  's/truncated = collectReferrers\(run\);/truncated = false;/'
run_mutant reference-targets-in-path-only "$JAVA/graphql/SearchAndReplaceQueries.java" replace-scope.spec.ts \
  's/^\s*collectReferenceTargets\(run, siteQuery\.execute\(\)\.getNodes\(\)\);$//'
run_mutant referrers-outside-path "$JAVA/graphql/SearchAndReplaceQueries.java" replace-scope.spec.ts \
  's/run\.inScope\(referrer\.getPath\(\)\)/true/'
run_mutant path-filter-outside-site "$JAVA/graphql/InputValidation.java" search-and-batch.spec.ts \
  's/if \(!path\.equals\(sitePath\) && !path\.startsWith\(sitePath \+ "\/"\)\)/if (false)/'
run_mutant path-filter-dot-segments "$JAVA/graphql/InputValidation.java" search-and-batch.spec.ts \
  's/if \(segment\.isEmpty\(\) \|\| "\."\.equals\(segment\) \|\| "\.\."\.equals\(segment\)\)/if (false)/'
run_mutant every-text-match-replaceable "$JAVA/graphql/SearchAndReplaceQueries.java" search-and-batch.spec.ts \
  's/return GqlNotReplaceableReason\.DIFFERENT_SPELLING;/return null;/'
run_mutant match-case-ignored "$JAVA/graphql/SearchAndReplaceQueries.java" search-and-batch.spec.ts \
  's/boolean ignoreCase = mode != TextReplacer\.Mode\.EXACT_MATCH;/boolean ignoreCase = true;/'
run_mutant quoted-greater-than-ends-tag "$JAVA/service/TextReplacer.java" replace-rich-text-links.spec.ts \
  "s/i = c == '=' \\? afterAttributeValue\\(html, i \\+ 1\\) : i \\+ 1;/i = i + 1;/"
run_mutant missing-link-target-replaceable "$JAVA/graphql/SearchAndReplaceQueries.java" replace-rich-text-links.spec.ts \
  's/\? GqlNotReplaceableReason\.MISSING_LINK_TARGET : null/? null : null/'
run_mutant missing-link-target-written "$JAVA/service/ReplaceEngine.java" replace-rich-text-links.spec.ts \
  's/if \(RichTextLinks\.hasMissingTarget\(node, name\)\)/if (false)/'
run_mutant links-not-compared "$JAVA/service/ReplaceEngine.java" replace-rich-text-links.spec.ts \
  's/if \(!links\.equals\(RichTextLinks\.links\(node, name\)\)\)/if (false)/'
run_mutant character-reference-split "$JAVA/service/TextReplacer.java" replace-scope.spec.ts \
  's/insideCharacterReferences\(text\), result\)/null, result)/'

echo "Restoring the original module"
deploy
echo "$survivors mutant(s) survived or not found"
exit "$survivors"
