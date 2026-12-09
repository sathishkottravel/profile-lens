# Spec Delta

## MODIFIED Requirements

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
