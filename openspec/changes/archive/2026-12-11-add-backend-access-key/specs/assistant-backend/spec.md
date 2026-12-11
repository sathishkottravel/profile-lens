# Spec Delta

## ADDED Requirements

### Requirement: Backend access key
The runtime configuration MAY set a backend access key. In backend mode the app SHALL send that key unchanged in an `X-API-Key` header on every request to the backend. When the key is missing, empty or not a string, the app SHALL send no `X-API-Key` header and SHALL start normally. The key SHALL NOT be shown in the UI or written to logs or browser storage.

#### Scenario: Key sent on every backend request
- **WHEN** the configuration sets a backend URL and the access key `site-key-1`
- **THEN** the ingest, ingestion-status, chat and model-list requests each carry the header `X-API-Key: site-key-1`

#### Scenario: No key configured
- **WHEN** the configuration sets a backend URL and no access key, or an empty one
- **THEN** backend requests carry no `X-API-Key` header and the app works as before

#### Scenario: Invalid key value
- **WHEN** the configuration sets the access key to a number or an object
- **THEN** the app ignores it, sends no `X-API-Key` header and starts normally

#### Scenario: Key without a backend
- **WHEN** the configuration sets an access key but no valid backend URL
- **THEN** the app runs in mock mode and makes no request with the key

#### Scenario: Backend rejects the key
- **WHEN** the backend answers a chat request with HTTP 401 because the key is wrong or revoked
- **THEN** the reply fails with the existing non-retryable "request couldn't be handled" message, and the key is not shown

## MODIFIED Requirements

### Requirement: LLM credentials stay on the backend
The app SHALL NOT hold, request, store or send LLM provider credentials. The only credential the runtime configuration MAY hold is the backend access key. That key is public: anyone who loads the app can read it. It SHALL only limit casual use of the backend and SHALL NOT be a provider key. Requests to the backend SHALL NOT carry provider API keys, tokens or an `Authorization` header added by the app. The backend access key SHALL be sent only in the `X-API-Key` header.

#### Scenario: No credentials in requests
- **WHEN** a chat request is sent to the backend
- **THEN** the request contains no provider API key, token, or `Authorization` header added by the app, and at most the backend access key in `X-API-Key`

#### Scenario: Secrets in configuration are ignored
- **WHEN** the configuration file also contains fields such as `token`, `openaiApiKey` or `authorization`
- **THEN** the app ignores those fields and never sends them

#### Scenario: Access key only in its header
- **WHEN** the configuration sets the backend access key and a chat request is sent
- **THEN** the key appears only in the `X-API-Key` header, and not in the URL, the request body or any other header
