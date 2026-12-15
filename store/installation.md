## Prerequisites

- Jahia 8.2.0.0 or later.
- The legacy module `org.jahia.modules:search-and-replace` must not be installed. It has the same
  module id, `search-and-replace`, and the two cannot be installed on the same Jahia.

## Install the module

1. Deploy the JAR of the module with the Jahia Module Manager, or with your deployment pipeline.
2. Install the module on each site that uses it. The screen is registered only for a site where the
   module is installed.

## Configure before the first use

The tool requires the `searchAndReplace` permission on the site node.

- The permission is declared under `site-admin`, so the role `site-administrator` holds it. A site
  administrator needs no configuration.
- To open the tool to editors, grant the permission to another role in **Administration > Roles**.

The jContent app is shown only to a user who holds the permission on a site where the module is
enabled.

> [!NOTE]
> The search and the replacement run in the `default` (edit) workspace. They do not run against
> `live`.
