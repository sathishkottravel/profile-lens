# structured-replies Specification

## Purpose
Renders structured data an agent returns (tables, key-value lists and JSON) as readable, accessible UI inside a reply, instead of leaving it as raw text.

## Requirements

### Requirement: Structured blocks in replies
A reply SHALL render each structured block it receives in the order received, after the reply text that preceded it. The supported kinds SHALL be `table`, `key-value` and `json`. Each block MAY have a title. Blocks SHALL be saved with the reply.

#### Scenario: Table block
- **WHEN** a reply sends a `table` block titled "Experience" with columns Company, Role and Years, and three rows
- **THEN** the reply shows a table captioned "Experience" with a header row and three body rows

#### Scenario: Key-value block
- **WHEN** a reply sends a `key-value` block with the items Location and Languages
- **THEN** the reply shows them as a labelled list

#### Scenario: JSON block
- **WHEN** a reply sends a `json` block
- **THEN** the reply shows it as formatted, syntax-highlighted JSON with a Copy button

### Requirement: Structured blocks are accessible and robust
Tables SHALL use semantic table markup with header cells, and SHALL scroll horizontally rather than overflow on narrow screens. Cell values SHALL be shown as plain text, never as HTML. A block of an unknown kind, or with a malformed shape, SHALL be skipped without failing the reply.

#### Scenario: HTML in a cell
- **WHEN** a table cell contains `<img src=x onerror=alert(1)>`
- **THEN** it is shown as literal text and no script runs

#### Scenario: Unknown block kind
- **WHEN** a reply sends a structured block of kind `chart`
- **THEN** the block is not shown, and the reply finishes normally

### Requirement: Copy includes structured blocks
Copying a reply SHALL include its structured blocks after the text. Tables and key-value lists SHALL be copied as Markdown, and JSON as a fenced code block.

#### Scenario: Copy a reply with a table
- **WHEN** the user copies a reply that has text and a table block
- **THEN** the clipboard holds the text followed by the table as a Markdown table
