# build-and-release Specification

## Purpose
Keeps `main` buildable and tested through automated checks, and publishes each change on `main` as a public GitHub Pages site whose backend is chosen per deployment.

## Requirements

### Requirement: Pull request checks
Every pull request to `main`, and every push to `main`, SHALL run an automated check that installs the locked dependencies, builds the app with the production configuration, and runs the unit test suite once. The check SHALL fail when any of these steps fail, and its result SHALL be shown on the pull request.

#### Scenario: Passing pull request
- **WHEN** a pull request to `main` builds and all unit tests pass
- **THEN** the check succeeds and the pull request shows it as passed

#### Scenario: Failing test
- **WHEN** a pull request to `main` contains a failing unit test
- **THEN** the check fails and the pull request shows it as failed

#### Scenario: Broken build
- **WHEN** a pull request to `main` does not compile, or exceeds a bundle budget error limit
- **THEN** the check fails before the tests run

### Requirement: Pages deployment
Each push to `main` SHALL build, test and publish the app to GitHub Pages. A deployment SHALL also be startable by hand. A failed build or test SHALL publish nothing, so the site keeps its previous version. Only one deployment SHALL run at a time, and a newer one SHALL replace a queued older one.

#### Scenario: Merge publishes the site
- **WHEN** a pull request is merged to `main` and its build and tests pass
- **THEN** the new version is published to the GitHub Pages site

#### Scenario: Failure keeps the old site
- **WHEN** the build or the tests fail during a deployment
- **THEN** nothing is published and the site keeps serving the previous version

#### Scenario: Manual deployment
- **WHEN** the owner starts the deployment by hand
- **THEN** the current `main` is built, tested and published

### Requirement: Sub-path hosting
The published site SHALL work when served from the repository's sub-path, `/profile-lens/`, on the GitHub Pages host. Scripts, styles, icons and `config.json` SHALL load from under that sub-path. A request for an unknown path under the site SHALL be answered with the app's own page (the app shell) instead of the host's not-found page. Routing within the app is unchanged.

#### Scenario: Opening the site
- **WHEN** a user opens `https://sathishkottravel.github.io/profile-lens/`
- **THEN** the chat loads with its styles and icons, and no asset request returns 404

#### Scenario: Unknown path
- **WHEN** a user opens a path under `/profile-lens/` that does not exist
- **THEN** the app shell loads rather than the GitHub Pages 404 page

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
