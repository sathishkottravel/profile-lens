# Spec Delta

## MODIFIED Requirements

### Requirement: Deployment backend setting
The published `config.json` SHALL take its `apiBaseUrl` from a repository variable at deploy time, so the site can use a hosted backend without a code change. When the variable is unset or empty, the site SHALL run in mock mode. The variable SHALL hold only a URL, never a secret. The published `config.json` SHALL take its backend access key from a repository secret at deploy time, and SHALL contain no key when that secret is unset or empty. The deploy log SHALL NOT print the key. The committed `public/config.json` SHALL stay unchanged and SHALL contain no key.

#### Scenario: Backend variable set
- **WHEN** the repository variable holds `https://api.example.com` and the site is deployed
- **THEN** the published `config.json` has `apiBaseUrl` `https://api.example.com` and the site talks to that backend

#### Scenario: Backend variable unset
- **WHEN** the repository variable is unset or empty and the site is deployed
- **THEN** the published `config.json` has an empty `apiBaseUrl` and the site runs in mock mode

#### Scenario: Unreachable backend
- **WHEN** the variable points to a backend that is down, or that rejects the site's origin
- **THEN** the site still loads, and chat requests fail with the app's existing retryable error messages

#### Scenario: Access key secret set
- **WHEN** the access-key repository secret holds `site-key-1` and the site is deployed
- **THEN** the published `config.json` has that key, the site sends it to the backend, and the deploy log shows the key masked rather than in clear text

#### Scenario: Access key secret unset
- **WHEN** the access-key repository secret is unset or empty and the site is deployed
- **THEN** the published `config.json` has no key and the site behaves exactly as before this change

#### Scenario: Committed configuration has no key
- **WHEN** a developer inspects `public/config.json` in the repository
- **THEN** it contains no access key
