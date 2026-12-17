# Moonstone CollectionBar, copied

`CollectionBar` and the hooks it needs, copied from [Jahia/moonstone#1625](https://github.com/Jahia/moonstone/pull/1625) at `0a6dc096`. No Moonstone release has them yet, and the app shell shares its own Moonstone with every module, so the module bundles this copy.

This module took the folder from [Jahia/browse-content-types](https://github.com/Jahia/browse-content-types) (`src/javascript/vendor/moonstone/`, main `1856691`), and dropped the two additions of that copy: the apply button of the selector and the groups of the Add filter menu.

The changes from the source are the imports only:

- `Menu`, `MenuItem`, `Tooltip`, `Typography` and the icons come from the shared `@jahia/moonstone`.
- `Button.tsx` wraps the shared `Button`, which takes no ref up to Moonstone 2.21: CollectionBar anchors its menus and moves the focus with refs on its buttons.
- `useControllableState`, `useRovingTabIndex` and `mergeHandlers` are copied in `hooks/`: Moonstone does not export its hooks.
- `layout.module.scss` is Moonstone's `globals/_layout.module.scss`.
- The tests and the stories stay in Moonstone.

Two changes for the build of this module, none in the code:

- `CollectionBar.tsx` starts with `// @ts-nocheck`. Moonstone checks it without `strict`, and this module type-checks with `strict`.
- The `ignorePatterns` of `oxlint.config.ts` leave this folder out, so the copy keeps the code style of Moonstone.

Delete this folder when the module requires a Moonstone version that contains `CollectionBar`, and import it from `@jahia/moonstone`.
