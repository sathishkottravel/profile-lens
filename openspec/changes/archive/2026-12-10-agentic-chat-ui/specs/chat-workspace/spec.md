# Spec Delta

## ADDED Requirements

### Requirement: Clear history
The sidebar SHALL offer a "Clear history" action whenever there is at least one conversation. Activating it SHALL ask for confirmation in a dialog that states how many conversations will be deleted and that this can't be undone. Confirming SHALL stop any reply in progress, delete all conversations from history and browser storage, and show the welcome screen. Cancelling SHALL change nothing. Clearing SHALL NOT bring back the sample history.

#### Scenario: Confirm clear
- **WHEN** the history has 5 conversations and the user activates "Clear history", then confirms
- **THEN** the history list shows its empty state, the welcome screen is shown, and the conversations are still gone after a reload

#### Scenario: Cancel clear
- **WHEN** the user activates "Clear history", then cancels
- **THEN** all conversations remain and focus returns to the "Clear history" action

#### Scenario: Nothing to clear
- **WHEN** the history is empty
- **THEN** no "Clear history" action is offered

#### Scenario: Clear during a reply
- **WHEN** a reply is streaming and the user confirms "Clear history"
- **THEN** the reply's request is aborted and all conversations are deleted
