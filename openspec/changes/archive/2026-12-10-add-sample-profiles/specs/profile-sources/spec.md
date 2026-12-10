# Spec Delta

## ADDED Requirements

### Requirement: Sample profile URLs
The welcome screen SHALL offer a "Try a sample" menu next to the profile URL field. It SHALL list a fixed set of public profile pages by person name, and SHALL leave out sites known to block automated reading, such as LinkedIn. Choosing a sample SHALL set it as the conversation's profile URL, the same way as entering it and pressing Add. The menu SHALL be operable by keyboard.

#### Scenario: Choosing a sample
- **WHEN** on the welcome screen the user opens "Try a sample" and chooses "Guido van Rossum"
- **THEN** `https://gvanrossum.github.io/` becomes the profile URL, and its chip shows that it is being read

#### Scenario: Keyboard use
- **WHEN** the user focuses "Try a sample", presses Enter, moves with the arrow keys and presses Enter on a sample
- **THEN** that sample becomes the profile URL

#### Scenario: Not shown once a URL is set
- **WHEN** the conversation already has a profile URL
- **THEN** the URL chip is shown instead of the input and the "Try a sample" menu

#### Scenario: Samples in mock mode
- **WHEN** no backend is configured and the user chooses a sample
- **THEN** the sample URL is set and its ingestion is simulated like any other URL
