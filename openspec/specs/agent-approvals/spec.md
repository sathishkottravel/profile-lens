# agent-approvals Specification

## Purpose
Lets a person approve or reject an action an AI agent wants to take before it happens, and lets the same reply continue with that decision, so the agent never acts without consent.

## Requirements

### Requirement: Approval requests pause the reply
When the agent requests approval, the reply SHALL show an approval card and SHALL stop generating. The card SHALL show the action's title, its description, its parameters, and a severity of info, warning or destructive. The reply SHALL be marked as awaiting approval, and SHALL NOT be shown as failed or stopped.

#### Scenario: Agent asks to send an email
- **WHEN** a reply streams some text, then an approval request titled "Send outreach email" with parameters `to` and `subject`, then ends
- **THEN** the reply shows that text and an approval card listing `to` and `subject` with Approve and Reject buttons, and the composer is usable again

### Requirement: Deciding resumes the same reply
Choosing Approve or Reject SHALL send the decision for that approval request to the assistant. The output that follows SHALL be appended to the same reply. The card SHALL then show the decision and SHALL no longer offer the buttons. The buttons SHALL show a pending state while the decision is being sent, and SHALL NOT accept a second decision.

#### Scenario: Approve
- **WHEN** the user activates Approve on the "Send outreach email" card
- **THEN** the card shows "Approved", new text and tool cards stream into the same reply, and the reply finishes

#### Scenario: Reject
- **WHEN** the user activates Reject
- **THEN** the card shows "Rejected" and the reply continues with the assistant's response to the rejection

#### Scenario: Double activation
- **WHEN** the user activates Approve twice quickly
- **THEN** only one decision is sent

### Requirement: Awaiting approval blocks new questions
While a conversation's latest reply awaits approval, sending a new question in that conversation SHALL be prevented. The composer SHALL explain that the pending request must be approved or rejected first. Other conversations SHALL be unaffected.

#### Scenario: Question while awaiting approval
- **WHEN** the latest reply awaits approval and the user tries to send a new question
- **THEN** the question is not sent and the composer says to approve or reject the pending request first

### Requirement: Pending approvals survive reload
A reply awaiting approval SHALL be saved as awaiting approval, with its request. After a reload it SHALL show the same card with working Approve and Reject buttons.

#### Scenario: Reload while awaiting approval
- **WHEN** the page is reloaded while a reply awaits approval
- **THEN** the card is shown again, and approving it resumes that reply

### Requirement: Failed decisions can be retried
If sending a decision fails, the reply SHALL show the failure with Retry, using the existing failure messages. Retrying SHALL resend the same decision.

#### Scenario: Network failure on approve
- **WHEN** the backend is unreachable when the user approves
- **THEN** the reply shows that the assistant couldn't be reached and offers Retry, and Retry resends the approval
