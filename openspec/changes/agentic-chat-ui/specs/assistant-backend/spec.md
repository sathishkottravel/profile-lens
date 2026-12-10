# Spec Delta

## ADDED Requirements

### Requirement: Agent event extension
In protocol version 1, the stream SHALL also accept these optional events: `status`, `retrieval`, `approval-request`, `structured` and `diagnostics`. Existing events SHALL accept these optional fields: tool `input`, tool `output` and `errorText`, citation `marker`, and `awaiting: "approval"` on `done`. Backends that send none of them SHALL keep working unchanged. Every new field SHALL be validated; a known event with a malformed new field SHALL be treated as a protocol error.

#### Scenario: v1 backend unchanged
- **WHEN** a backend sends only the original v1 events
- **THEN** replies stream and finish exactly as before

#### Scenario: Malformed extension event
- **WHEN** a backend sends a `retrieval` event whose `references` is not a list
- **THEN** the reply fails with the generic failure message and offers Retry

#### Scenario: Extension documented
- **WHEN** a developer reads the backend protocol document
- **THEN** it lists every new event and field with its shape, meaning and an example transcript that includes an approval request

### Requirement: Model and approval in chat requests
A chat request SHALL include `model` when the user has chosen a model, and SHALL leave it out otherwise. A request that answers an approval SHALL repeat the original question and history. It SHALL carry `approval: { approvalId, decision }`, where `decision` is `approve` or `reject`, and the stream that follows SHALL continue the paused reply.

#### Scenario: Approval decision request
- **WHEN** the user approves request `apr_1`
- **THEN** the app sends a chat request with the same question and `approval: { "approvalId": "apr_1", "decision": "approve" }`

### Requirement: Model list endpoint
In backend mode the app SHALL request the available models from `GET /models` at startup. The response SHALL be `{ default, models: [{ id, default }] }`. A failed request, or a malformed response, SHALL leave model selection on the backend default without showing an error.

#### Scenario: Models loaded
- **WHEN** `GET /models` returns three models
- **THEN** the model picker lists those three models
