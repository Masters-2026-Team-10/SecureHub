# scan-configurations Specification

## Purpose

Lets project members name reusable SAST and DAST configurations while keeping each configuration label distinct from the source that it scans.

## Requirements

### Requirement: Configuration names are independent of scan sources
The system SHALL store a saved configuration's user-provided name independently from the identity and display name of its scan source.

#### Scenario: Create a SAST configuration
- **WHEN** a member creates a SAST configuration named `Production scans` for `https://github.com/acme/payments.git`
- **THEN** the configuration is named `Production scans`
- **AND** its linked repository is named `acme/payments`

#### Scenario: Rename a SAST configuration
- **WHEN** a member changes a SAST configuration name
- **THEN** the saved configuration name changes
- **AND** the linked repository name remains derived from its GitHub URL

### Requirement: GitHub repository names identify their source
The system SHALL store the owner and repository path from a supported public GitHub HTTPS clone URL as the canonical repository name, independently from the clone URL and default branch.

#### Scenario: Create a repository from a clone URL
- **WHEN** the system accepts `https://github.com/acme/payments.git` as a repository source
- **THEN** it stores `acme/payments` as the repository name
- **AND** it preserves the clone URL and selected default branch in their respective fields

#### Scenario: Existing repository names are normalized
- **WHEN** the repository-name migration runs
- **THEN** each existing supported GitHub repository name is updated to its owner/repository path from the stored clone URL

### Requirement: Saved configuration rows show both the label and source
The saved configuration list SHALL identify the configuration by its name and separately show the target source, including when the source text equals the configuration name.

#### Scenario: Show a SAST repository and branch
- **WHEN** a SAST configuration appears in the saved configuration list
- **THEN** the row shows its configuration name
- **AND** the row shows the canonical repository name and selected branch as its source

#### Scenario: Show a DAST target URL
- **WHEN** a DAST configuration appears in the saved configuration list
- **THEN** the row shows its configuration name
- **AND** the row shows its target URL as its source
