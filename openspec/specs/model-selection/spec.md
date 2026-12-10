# model-selection Specification

## Purpose
Lets users choose which language model answers their questions, from the models the assistant backend offers, and remembers that choice across visits.

## Requirements

### Requirement: Model picker lists available models
The chat header SHALL show a model picker naming the current model. In backend mode the picker SHALL list the models the backend reports, with the backend's default marked. In mock mode it SHALL list a fixed set of mock models. When the model list can't be loaded, the picker SHALL show "Default model" and SHALL stay usable without other choices. It SHALL NOT show an error.

#### Scenario: Backend models
- **WHEN** the backend reports Gemini (default), OpenAI and Claude models
- **THEN** the picker shows the Gemini model as current, and lists all three with the default marked

#### Scenario: Model list unavailable
- **WHEN** the request for the model list fails
- **THEN** the picker shows "Default model", and questions are sent without a model

### Requirement: Chosen model is used for new questions
Choosing a model SHALL make it the model for questions sent afterwards, in every conversation. Each question SHALL be sent with the chosen model. When no model has been chosen, the question SHALL be sent without one, so the backend's default applies. Replies already in progress SHALL NOT change model.

#### Scenario: Switch to Claude
- **WHEN** the user chooses the Claude model and asks a question
- **THEN** the chat request names that model, and the reply's diagnostics show it

### Requirement: Model choice is remembered
The chosen model SHALL be saved in the browser and restored on the next visit. A remembered model that the backend no longer offers SHALL be ignored, and the picker SHALL fall back to the default.

#### Scenario: Remembered choice
- **WHEN** the user chose the OpenAI model and reloads the page
- **THEN** the picker still shows the OpenAI model

#### Scenario: Model removed on the backend
- **WHEN** the remembered model is no longer in the backend's list
- **THEN** the picker shows the backend default, and questions are sent without a model
