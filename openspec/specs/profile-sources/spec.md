# profile-sources Specification

## Purpose

Lets users identify the person they are asking about by entering a website or professional profile URL, attaching a document such as a CV, or both, and keeps that source visible within the conversation.

## Requirements

### Requirement: Profile URL input
A conversation SHALL accept one profile URL: a personal website or professional profile. Only absolute `http` or `https` URLs SHALL be accepted. A bare domain SHALL be normalized to `https://`. Invalid input SHALL show an inline error and SHALL NOT be saved.

#### Scenario: Valid profile URL
- **WHEN** the user enters `linkedin.com/in/jane-doe` and confirms
- **THEN** the source is saved as `https://linkedin.com/in/jane-doe` and shown as the active profile

#### Scenario: Invalid URL rejected
- **WHEN** the user enters `not a url` or `javascript:alert(1)` and confirms
- **THEN** an inline validation message is shown and no source is saved

### Requirement: Document attachment
Users SHALL be able to attach CV documents (PDF, DOC, DOCX, TXT, MD) from the composer's attach button or by dropping files onto the chat area. A conversation SHALL hold at most 3 documents of at most 10 MB each. Files SHALL stay in the browser and SHALL NOT be uploaded or parsed.

#### Scenario: Attaching a CV
- **WHEN** the user attaches `jane-cv.pdf` (240 KB)
- **THEN** a chip showing the file name and size appears with the conversation's sources

#### Scenario: Unsupported or oversized file
- **WHEN** the user attaches a `.exe` file or a 25 MB PDF
- **THEN** the file is not attached and a message explains the allowed types and size

#### Scenario: Attachment limit
- **WHEN** 3 documents are attached and the user attaches another
- **THEN** it is not attached and a message states the limit

### Requirement: Removing and changing sources
Users SHALL be able to remove an attached document and to clear or replace the profile URL at any time. Changes SHALL apply to subsequent replies only.

#### Scenario: Removing a document
- **WHEN** the user activates remove on a document chip
- **THEN** the chip disappears and the document is no longer part of the conversation's sources

### Requirement: Active source is visible
The conversation's current sources (URL and documents) SHALL be shown above the composer and recorded with each sent user message. Switching conversations SHALL show that conversation's own sources.

#### Scenario: Sources follow the conversation
- **WHEN** the user switches from a conversation with source A to one with source B
- **THEN** the source area shows B

### Requirement: Asking without a source
Users SHALL be able to send a message when no source is set. The mock assistant SHALL reply asking for a profile URL or a CV instead of describing a person.

#### Scenario: No source provided
- **WHEN** the user asks "What are their key skills?" with no URL or document
- **THEN** the reply asks the user to add a profile URL or attach a CV
