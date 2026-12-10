# Spec Delta

## ADDED Requirements

### Requirement: Inline citation markers
A citation MAY carry a marker number. In the reply text, a bracketed number such as `[1]` that matches a citation's marker SHALL render as a small citation chip instead of literal text. Focusing or hovering the chip SHALL show that source's preview. Activating a URL citation's chip SHALL open the source in a new tab, as the Sources row does. A bracketed number with no matching citation SHALL stay plain text. Markers inside code SHALL never be converted.

#### Scenario: Marker in reply text
- **WHEN** a reply's text contains "Jane leads the platform team [1]." and the reply cites the profile URL with marker 1
- **THEN** "[1]" is shown as a citation chip, and focusing it shows the profile URL's title and description

#### Scenario: Marker without citation
- **WHEN** the text contains "[3]" but no citation has marker 3
- **THEN** "[3]" is shown as plain text

#### Scenario: Marker inside code
- **WHEN** the text contains the code span `` `arr[1]` ``
- **THEN** the code is shown unchanged

#### Scenario: Chip accessible name
- **WHEN** a screen reader reaches the chip for marker 1
- **THEN** it announces "Source 1:" followed by the source label
