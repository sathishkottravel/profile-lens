# Spec Delta

## ADDED Requirements

### Requirement: Profile URL ingestion status
Setting a profile URL SHALL start reading it for the assistant: the backend ingests it, or the mock simulates ingestion in mock mode. The URL chip SHALL show whether the URL is being read, is ready, or could not be read. A URL that could not be read SHALL offer a retry action. The status SHALL be announced to assistive technology.

#### Scenario: Reading a new URL
- **WHEN** the user sets `linkedin.com/in/jane-doe` as the profile URL
- **THEN** the URL chip shows that the profile is being read, then shows it as ready when ingestion completes

#### Scenario: URL could not be read
- **WHEN** ingestion of the profile URL fails
- **THEN** the URL chip shows that the profile couldn't be read and offers Retry

#### Scenario: Retrying ingestion
- **WHEN** the user activates Retry on a URL that couldn't be read
- **THEN** the chip shows the URL as being read again

#### Scenario: Simulated ingestion failure in mock mode
- **WHEN** in mock mode the user sets a URL containing `simulate-ingest-error`
- **THEN** the first ingestion of that URL fails and retrying it succeeds

### Requirement: Questions wait for URL ingestion
A question sent while the conversation's profile URL is still being read SHALL wait until ingestion finishes before the reply is requested, and the reply SHALL show what it is waiting for. If ingestion fails, the reply SHALL fail with a retryable message saying the profile couldn't be read.

#### Scenario: Asking while the URL is being read
- **WHEN** the user sends a question while the profile URL is still being read
- **THEN** the reply shows that it is reading the profile and starts streaming once ingestion is ready

#### Scenario: Ingestion fails while a question waits
- **WHEN** ingestion fails while a question is waiting for it
- **THEN** the reply fails with a message that the profile couldn't be read, and Retry reads the URL again before answering

### Requirement: Ingestion state is remembered per backend
A profile URL's ingestion state SHALL be saved with its conversation and reused after a reload while the same backend is configured. When the configured backend is different from the one that read the URL, the URL SHALL be read again when its conversation is opened. Ingestion that was in progress when the page closed SHALL resume when its conversation is opened.

#### Scenario: Reload keeps a ready URL
- **WHEN** a conversation's URL was read and the page is reloaded with the same backend
- **THEN** the URL chip shows it as ready without reading it again

#### Scenario: Backend changed
- **WHEN** a conversation's URL was read by one backend and the app is reopened with a different backend URL
- **THEN** opening that conversation reads the URL again

### Requirement: Documents stay in the browser in backend mode
When a backend is configured, document chips SHALL state that the document stays in the browser and is not used by the assistant. Documents SHALL NOT be included in requests to the backend, neither as files nor as their contents.

#### Scenario: Document in backend mode
- **WHEN** a backend is configured and the user attaches `jane-cv.pdf` and asks a question
- **THEN** the chip states the document stays in the browser, and the chat request contains neither the file nor its contents

## MODIFIED Requirements

### Requirement: Asking without a source
Users SHALL be able to send a message when no source is set. In mock mode, the assistant SHALL reply asking for a profile URL or a CV instead of describing a person. In backend mode, the question SHALL be sent with no sources and the backend SHALL decide the reply.

#### Scenario: No source provided
- **WHEN** in mock mode the user asks "What are their key skills?" with no URL or document
- **THEN** the reply asks the user to add a profile URL or attach a CV

#### Scenario: No source in backend mode
- **WHEN** a backend is configured and the user asks a question with no profile URL
- **THEN** the chat request is sent with an empty source list
