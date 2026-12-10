# reply-citations Specification

## Purpose

Lets users see which of the conversation's profile sources an assistant reply draws on, so they can judge and check what it says about the person.

## Requirements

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

### Requirement: Sources shown under a finished reply
A finished or stopped reply that has citations SHALL show a "Sources" row under its text, with one item per citation. While a reply is still pending or streaming, its sources SHALL NOT be shown.

#### Scenario: Sources appear when streaming ends
- **WHEN** a reply with citations finishes streaming
- **THEN** a "Sources" row with one item per citation appears under that reply

#### Scenario: No sources while streaming
- **WHEN** a reply is still streaming
- **THEN** no "Sources" row is shown for it

### Requirement: URL citations open the source
A citation of a profile URL SHALL show the site's domain, and SHALL link to the URL in a new tab with no referrer. Hovering or focusing it SHALL show a preview with the citation's title and a short description. Showing a citation SHALL NOT make any network request.

#### Scenario: Opening a URL citation
- **WHEN** the user activates the citation for `https://linkedin.com/in/jane-doe`
- **THEN** that URL opens in a new tab

#### Scenario: No favicon or preview fetch
- **WHEN** a reply with a URL citation is displayed
- **THEN** no request is made for a favicon or a page preview

### Requirement: Document citations are labels only
A citation of an attached document SHALL show the document's file name. It SHALL NOT link anywhere, because the file is never uploaded.

#### Scenario: CV citation
- **WHEN** a reply cites `jane-cv.pdf`
- **THEN** the Sources row shows `jane-cv.pdf` as a label that is not a link

### Requirement: Citations are kept with the reply
A reply's citations SHALL be saved and restored with its conversation history. They SHALL keep naming the source even if that source is later removed from the conversation.

#### Scenario: Citations after reload
- **WHEN** a conversation with a cited reply is reloaded
- **THEN** the reply shows the same Sources row as before

#### Scenario: Source removed later
- **WHEN** the user removes the profile URL after a reply cited it
- **THEN** that reply still shows the URL citation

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
