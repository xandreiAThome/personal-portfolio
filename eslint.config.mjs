import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Import boundaries (ADR 0004): built-in `no-restricted-imports` only, per
// directory, at `error` severity. Patterns match the `@/...` specifier
// strings below, so cross-bucket imports must use the `@/` alias — a relative
// cross-bucket import (`../../projects/...`) would bypass this rule. There
// are zero such imports today; `@/` is the convention for cross-bucket edges.
// Buckets: `app/**` and `scripts/**` (plus root configs) are unrestricted and
// get no boundary block. Test files are exempt (last block below).

const EXTENSIONS = "{js,jsx,mjs,ts,tsx,mts,cts}";

// A feature bucket needs both the bare specifier and the `/**` form: the
// pattern matcher does not let `@/features/projects/**` match the bare
// `@/features/projects`.
const featureGroup = (...names) =>
  names.flatMap((name) => [`@/features/${name}`, `@/features/${name}/**`]);
const appGroup = ["@/app", "@/app/**"];
const sharedGroup = ["@/shared", "@/shared/**"];

const SECTIONS = ["home", "projects", "astrophotos", "contact"];

// A Section may import its own bucket, the journey/sky foundations, shared,
// and data. It must not import sibling Sections, site, or app (any import
// kind), and may import content types only — runtime content imports are
// banned (`allowTypeImports` exempts `import type` and all-type specifiers;
// a mixed value + inline-type import counts as runtime).
function sectionBlock(section, { withSite = true } = {}) {
  const siblings = SECTIONS.filter((name) => name !== section);
  return {
    files: [`features/${section}/**/*.${EXTENSIONS}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                ...featureGroup(...siblings),
                ...(withSite ? featureGroup("site") : []),
                ...appGroup,
              ],
              caseSensitive: true,
              message:
                "Sections must not import sibling Sections, site, or app. Import from journey, sky, shared, or data instead.",
            },
            {
              group: featureGroup("content"),
              allowTypeImports: true,
              caseSensitive: true,
              message: "Sections may import content types only, not runtime values.",
            },
          ],
        },
      ],
    },
  };
}

// Journey and sky are one foundation zone: edges between them (including the
// existing cycle) are unrestricted by omission. The foundation may import
// shared and data, and projects/astrophotos/content types only. It must not
// import home/contact, site, or app (any import kind) — except per-file
// below.
function foundationPatterns({ withApp = true } = {}) {
  return [
    {
      group: [
        ...featureGroup("home", "contact", "site"),
        ...(withApp ? appGroup : []),
      ],
      caseSensitive: true,
      message:
        "Foundation features (journey/sky) must not import home/contact, site, or app. Projects, astrophotos, and content are type-only (see below).",
    },
    {
      group: featureGroup("projects", "astrophotos", "content"),
      allowTypeImports: true,
      caseSensitive: true,
      message:
        "Foundation features may import projects/astrophotos/content types only, not runtime values.",
    },
  ];
}

const foundationBlock = {
  files: [
    `features/journey/**/*.${EXTENSIONS}`,
    `features/sky/**/*.${EXTENSIONS}`,
  ],
  rules: {
    "no-restricted-imports": ["error", { patterns: foundationPatterns() }],
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    "**/.next/**",
    "**/node_modules/**",
    "**/build/**",
    "**/dist/**",
    "next-env.d.ts",
    // Agent worktrees in .claude/worktrees/ hold full copies of the repo.
    ".claude/**",
  ]),
  // Sections: home, projects, astrophotos, contact.
  ...SECTIONS.map((section) => sectionBlock(section)),
  // Foundation: journey and sky as one zone.
  foundationBlock,
  // Named exception: journey-scene imports `@/app/scene-composition`
  // (runtime). ADR 0004 composition pattern: `app/` passes Section scene
  // pieces to the journey scene as a single object, and the journey scene
  // imports that composition. This restates the foundation patterns without
  // the app group, so the rest of `journey/**` stays banned from `app/**`.
  {
    files: ["features/journey/scene/journey-scene.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: foundationPatterns({ withApp: false }) },
      ],
    },
  },
  // Site shell: may import journey, shared, and data. Must not import
  // Sections, content, sky, or app (any import kind).
  {
    files: [`features/site/**/*.${EXTENSIONS}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [...featureGroup(...SECTIONS, "content", "sky"), ...appGroup],
              caseSensitive: true,
              message:
                "The site shell must not import Sections, content, sky, or app. Import from journey, shared, or data instead.",
            },
          ],
        },
      ],
    },
  },
  // Content loading: may import sky, external packages, and data. Must not
  // import other features, shared, or app (any import kind).
  {
    files: [`features/content/**/*.${EXTENSIONS}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                ...featureGroup(
                  "journey",
                  "home",
                  "projects",
                  "astrophotos",
                  "contact",
                  "site",
                ),
                ...sharedGroup,
                ...appGroup,
              ],
              caseSensitive: true,
              message:
                "Content loading must not import other features, shared, or app. Import from sky or data instead.",
            },
          ],
        },
      ],
    },
  },
  // Shared: may import its own bucket, external packages, and data. Must not
  // import any feature or app (any import kind).
  {
    files: [`shared/**/*.${EXTENSIONS}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/features", "@/features/**", ...appGroup],
              caseSensitive: true,
              message:
                "Shared code must not import features or app. Import from shared or data instead.",
            },
          ],
        },
      ],
    },
  },
  // Named exception: contact-stretch imports
  // `@/features/site/molecules/credits-caption` (runtime, including its
  // inline `type DistanceSource`, so the import counts as runtime).
  // credits-caption is a single-consumer site molecule used by the contact
  // section. This restates the contact section patterns without the site
  // group, so the rest of `contact/**` stays banned from `site/**`.
  {
    ...sectionBlock("contact", { withSite: false }),
    files: ["features/contact/contact-stretch.tsx"],
  },
  // Tests are exempt from the boundary rule entirely: they may cross buckets
  // freely to exercise the code under test. This block must stay last so it
  // wins over every zone and per-file block above.
  {
    files: [`**/*.test.${EXTENSIONS}`],
    rules: { "no-restricted-imports": "off" },
  },
]);

export default eslintConfig;
