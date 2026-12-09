# Spec Delta

## MODIFIED Requirements

### Requirement: Replies cite their sources
An assistant reply that draws on the conversation's profile sources SHALL carry citations naming those sources. A citation SHALL only name a source that the conversation had when the question was sent; a citation the assistant sends for any other source SHALL be ignored. Repeated citations of the same source SHALL be shown once.

#### Scenario: Reply citing URL and CV
- **WHEN** in mock mode the user asks about skills in a conversation whose sources are `https://linkedin.com/in/jane-doe` and `jane-cv.pdf`
- **THEN** the finished reply has two citations, one for each source

#### Scenario: Reply without sources
- **WHEN** the user asks a question in a conversation with no profile source
- **THEN** the reply has no citations

#### Scenario: Backend cites the profile URL
- **WHEN** a backend reply sends a citation for the conversation's profile URL with the title "Jane Doe – LinkedIn"
- **THEN** the finished reply shows a citation for that URL with that title in its preview

#### Scenario: Unknown or repeated citations
- **WHEN** a backend reply cites a source the conversation doesn't have, and cites the profile URL twice
- **THEN** the unknown citation is ignored and the profile URL is shown once
