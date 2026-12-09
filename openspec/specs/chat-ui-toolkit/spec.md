# chat-ui-toolkit Specification

## Purpose

Provides the chat UI component foundation (composer, chat container, chat turns, and their underlying primitives) that Profile Lens chat features are built from, with consistent styling, theming and build health.

## Requirements

### Requirement: Toolkit compatible with the project's framework versions
The chat UI toolkit and its underlying primitive library SHALL be installed at versions whose declared support covers the project's existing framework major version, styling engine major version and runtime version. The existing framework version SHALL NOT be upgraded or downgraded to fit the toolkit.

#### Scenario: Dependency install has no peer conflicts
- **WHEN** dependencies are installed from a clean checkout
- **THEN** installation completes without peer-dependency resolution errors and without `--force` or `--legacy-peer-deps`

#### Scenario: Framework version unchanged
- **WHEN** the change is applied
- **THEN** the project's framework package versions in the manifest are the same as before the change

### Requirement: Baseline chat components available to the application
The project SHALL contain the composer, chat container and chat turn components as source the project owns, along with the primitives they depend on. Application code SHALL be able to import them through stable import paths.

#### Scenario: Components importable
- **WHEN** a standalone application component imports the composer, chat container and chat turn components through their configured import paths
- **THEN** the application compiles without unresolved-module or unknown-element errors

#### Scenario: No runtime dependency on the generator package
- **WHEN** the production bundle is built
- **THEN** no generator or schematic package is part of the application's runtime imports

### Requirement: Components use standalone and signal-based APIs
All chat UI components added to the project SHALL be standalone components that use signal-based inputs, outputs and models. They SHALL NOT require NgModule registration.

#### Scenario: Used without NgModules
- **WHEN** a component is added to a standalone component's `imports`
- **THEN** it renders without any NgModule declaration or module import

### Requirement: Shared theme and utility styling applied globally
The global stylesheet SHALL load the utility-first styling engine, followed by the primitive library's preset and theme tokens. Chat components SHALL render with the themed colors, radii and animations on any route.

#### Scenario: Themed component renders styled
- **WHEN** a generated button or composer is placed on a page
- **THEN** it renders with the theme's background, foreground and border tokens applied, not as unstyled HTML

#### Scenario: Existing utility classes keep working
- **WHEN** application markup that uses utility classes (for example the chat workspace layout) is rendered
- **THEN** those utility styles apply

### Requirement: Existing project structure and behavior preserved
The toolkit integration SHALL be additive. The application bootstrap, build and test builders, and PostCSS configuration SHALL keep their current behavior. The project SHALL NOT be re-scaffolded. The root route SHALL render the chat feature component.

#### Scenario: Default route unchanged
- **WHEN** the application is served and the root route is opened
- **THEN** the root route still lazy-loads the chat feature component, which now renders the chat workspace

### Requirement: Application builds and tests pass
After integration, the production build and the existing unit test suite SHALL complete successfully, and the build SHALL stay within the configured bundle budgets.

#### Scenario: Production build succeeds
- **WHEN** the production build is run
- **THEN** it exits successfully with no errors and no budget errors

#### Scenario: Unit tests pass
- **WHEN** the unit test command is run
- **THEN** all existing tests pass
