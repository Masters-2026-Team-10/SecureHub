# SecureHub Detailed Use-Case Specifications

## 1. Purpose and scope

This document expands the use cases in the SecureHub overview and its four supporting diagrams into report-ready specifications. It describes the deployed SecureHub web application with AWS Cognito sign-in and its Telegram integration. Project access follows the Owner, Editor, and Viewer roles.

SecureHub is the system boundary. AWS Cognito, Google sign-in through Cognito, GitHub, an authorized website scanned by DAST, the configured AI model provider, and the Telegram Bot API are external systems. The scan scheduler, message queue, API services, and scanner workers are internal parts of SecureHub; they are not user actors in these use cases.

Unless stated otherwise, project actions apply only to the selected project. A user's role is assigned per project. Owner has Editor and Viewer capabilities, and Editor has Viewer capabilities. Any authenticated user can create a project and becomes its Owner. Roles held in existing projects do not limit project creation.

## 2. Actors and access rules

| Actor | Meaning |
| --- | --- |
| Unauthenticated visitor | Person who has not signed in and can use the supported authentication flows. |
| Authenticated user | Signed-in person who can create a project and use personal account functions. |
| Viewer | Project member with read access to project data, scans, findings, and saved AI advice. |
| Editor | Project member who can perform Viewer actions and manage scans and finding triage. |
| Owner | Project member who can perform Editor actions and manage project membership and roles. |
| AWS Cognito | External identity provider for sign-in, account creation, password recovery, and sign-in challenges. Google authentication is offered through Cognito. |
| GitHub | External source for supported public repositories used by SAST. |
| Website under test | External website the project member confirms they are authorized to scan with DAST. |
| AI model provider | Configured external provider that generates AI explanations or bot advice. |
| Telegram Bot API | External platform used to link Telegram and deliver bot messages and notifications. |

### Role summary

| Capability | Authenticated user | Viewer | Editor | Owner |
| --- | --- | --- | --- | --- |
| Create a project | Yes | Yes | Yes | Yes |
| View a project and its data | — | Yes | Yes | Yes |
| Configure, schedule, run, or cancel scans | — | — | Yes | Yes |
| Triage findings and request a new finding explanation | — | — | Yes | Yes |
| Invite members, change roles, remove members | — | — | — | Yes |
| Use personal notifications and linked Telegram features | Signed-in project member | Yes | Yes | Yes |

## 3. Identity and projects

### UC-ID-01 — Sign in

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-ID-01 |
| --- | --- |
| **Use Case Name** | Sign in |
| **Brief Description** | Authenticates the visitor using an enabled sign-in method and starts a SecureHub session. |
| **Actors** | - Primary: Unauthenticated visitor.<br>- Supporting: AWS Cognito and Google for the federated sign-in flow. |
| **Pre-Conditions** | The visitor has an account or can authenticate through a configured identity provider. |
| **Post-Conditions** | A valid session exists, or the visitor remains unauthenticated. |
| **Trigger** | The visitor opens SecureHub's sign-in page. |
| **Basic Flows** | 1. SecureHub presents the sign-in options enabled for the deployment.<br>2. The visitor enters their email and password and selects Sign in.<br>3. SecureHub submits the credentials to AWS Cognito.<br>4. Cognito validates the credentials and returns an authenticated identity.<br>5. SecureHub establishes a session and opens the user's accessible projects. |
| **Alternative Flows** | - With Google sign-in, SecureHub redirects the visitor through Cognito to Google, then handles the return from the identity provider.<br>- If Cognito requires an additional challenge, the visitor continues with [UC-ID-02 — Complete sign-in challenge](#uc-id-02--complete-sign-in-challenge).<br>- If credentials are invalid, the visitor remains signed out and receives an error.<br>- If authentication is unavailable, SecureHub reports that sign-in could not be completed. |
| **Special Requirements** | None identified. |
| **Extension Points** | Additional sign-in verification. If Cognito requires a challenge, UC-ID-02 runs before SecureHub establishes the session. |

### UC-ID-02 — Complete sign-in challenge

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-ID-02 |
| --- | --- |
| **Use Case Name** | Complete sign-in challenge |
| **Brief Description** | Completes an additional authentication step when Cognito requests one. |
| **Actors** | - Primary: Unauthenticated visitor with a sign-in in progress.<br>- Supporting: AWS Cognito. |
| **Pre-Conditions** | The visitor submitted valid credentials and Cognito has requested an additional challenge. |
| **Post-Conditions** | Authentication is complete, or no authenticated session is created. |
| **Trigger** | SecureHub displays the challenge requested by Cognito. |
| **Basic Flows** | 1. SecureHub displays the required challenge step.<br>2. The visitor supplies the requested response.<br>3. SecureHub sends the response to Cognito.<br>4. Cognito verifies it and completes authentication.<br>5. SecureHub establishes the session and opens the user's accessible projects. |
| **Alternative Flows** | - If the response is incorrect or expired, Cognito rejects it and SecureHub lets the visitor retry or restart sign-in.<br>- If Cognito does not require a challenge, this use case does not occur; it extends sign-in only when requested. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-ID-03 — Create account

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-ID-03 |
| --- | --- |
| **Use Case Name** | Create account |
| **Brief Description** | Registers an account through Cognito when self-service registration is enabled. |
| **Actors** | - Primary: Unauthenticated visitor.<br>- Supporting: AWS Cognito. |
| **Pre-Conditions** | Self-service account creation is enabled in Cognito. |
| **Post-Conditions** | A Cognito account is created, or the visitor is told why registration did not complete. |
| **Trigger** | The visitor selects the create-account option. |
| **Basic Flows** | 1. SecureHub displays the account-registration fields.<br>2. The visitor enters the required account information and submits it.<br>3. SecureHub sends the registration request to Cognito.<br>4. Cognito creates the account and performs any required verification.<br>5. The visitor signs in; SecureHub opens accessible projects or an empty project list. |
| **Alternative Flows** | - If the address is already registered or the submitted data is invalid, SecureHub reports the problem and allows correction.<br>- If verification or a sign-in challenge is required, the visitor completes the provider's requested step before using the account.<br>- This use case is unavailable when Cognito account creation is not enabled. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-ID-04 — Recover password

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-ID-04 |
| --- | --- |
| **Use Case Name** | Recover password |
| **Brief Description** | Lets a visitor recover an account password through Cognito. |
| **Actors** | - Primary: Unauthenticated visitor.<br>- Supporting: AWS Cognito. |
| **Pre-Conditions** | The visitor has a Cognito account with a recoverable password. |
| **Post-Conditions** | The Cognito password is reset, or it remains unchanged. |
| **Trigger** | The visitor selects the password-recovery option. |
| **Basic Flows** | 1. SecureHub asks for the account identifier required by Cognito.<br>2. The visitor submits it.<br>3. Cognito sends or initiates its verification step.<br>4. The visitor enters the verification response and a replacement password.<br>5. Cognito confirms the reset and SecureHub returns the visitor to sign-in. |
| **Alternative Flows** | - If the account identifier or verification response is invalid or expired, the visitor is prompted to retry or restart recovery.<br>- If Cognito is unavailable, SecureHub reports that recovery could not be completed. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-ID-05 — Sign out

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-ID-05 |
| --- | --- |
| **Use Case Name** | Sign out |
| **Brief Description** | Ends the user’s active SecureHub session. |
| **Actors** | - Primary: Authenticated user. |
| **Pre-Conditions** | The user has an active SecureHub session. |
| **Post-Conditions** | The browser no longer has an active SecureHub session for that user. |
| **Trigger** | The user selects Sign out. |
| **Basic Flows** | 1. SecureHub ends the current session.<br>2. SecureHub clears the browser's authenticated state.<br>3. SecureHub returns the user to the sign-in page. |
| **Alternative Flows** | If the session has already expired, SecureHub clears the browser session and returns the user to sign-in. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-PRJ-01 — View accessible projects and overview

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-PRJ-01 |
| --- | --- |
| **Use Case Name** | View accessible projects and overview |
| **Brief Description** | Shows the projects the user can access and the selected project’s overview data. |
| **Actors** | - Primary: Authenticated user. Viewing project data requires Viewer, Editor, or Owner membership in the selected project. |
| **Pre-Conditions** | The user is signed in. |
| **Post-Conditions** | The user sees data for a project they can access; no project data is changed. |
| **Trigger** | The user opens the project list or selects a project. |
| **Basic Flows** | 1. SecureHub lists projects where the user is a member.<br>2. The user selects a project.<br>3. SecureHub displays its overview, including available scan and finding metrics and recent project information.<br>4. The project role determines which further actions are available. |
| **Alternative Flows** | - If the user has no projects, SecureHub displays an empty state and offers project creation.<br>- If the project cannot be loaded, SecureHub displays an error and allows retry.<br>- If the user's membership has been removed, SecureHub denies access to the project. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-PRJ-02 — Create project

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-PRJ-02 |
| --- | --- |
| **Use Case Name** | Create project |
| **Brief Description** | Creates a project and grants its creator the Owner role. |
| **Actors** | - Primary: Authenticated user. |
| **Pre-Conditions** | The user is signed in. |
| **Post-Conditions** | The project exists and its creator has Owner access. |
| **Trigger** | The user selects Create project. |
| **Basic Flows** | 1. SecureHub displays the project creation form.<br>2. The user enters a valid name and submits it.<br>3. SecureHub creates the project.<br>4. SecureHub adds the creator as the project's Owner.<br>5. SecureHub opens the new project. |
| **Alternative Flows** | If the name is missing or the request fails, SecureHub reports the problem and does not create a partial project. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-PRJ-03 — View project members and roles

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-PRJ-03 |
| --- | --- |
| **Use Case Name** | View project members and roles |
| **Brief Description** | Shows project members and their project-scoped roles. |
| **Actors** | - Primary: Project member (Viewer, Editor, or Owner). |
| **Pre-Conditions** | The user belongs to the selected project. |
| **Post-Conditions** | The user has viewed membership data; no membership is changed. |
| **Trigger** | The user opens the project's people or membership view. |
| **Basic Flows** | 1. SecureHub checks the user's project membership.<br>2. SecureHub displays project members and their roles.<br>3. Where available, SecureHub also displays invitation status and expiry information. |
| **Alternative Flows** | If the user is not a project member, SecureHub denies access. If membership data cannot be loaded, SecureHub displays an error. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-PRJ-04 — Invite member to project

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-PRJ-04 |
| --- | --- |
| **Use Case Name** | Invite member to project |
| **Brief Description** | Lets an Owner invite a person and assign a project role. |
| **Actors** | - Primary: Owner. |
| **Pre-Conditions** | The Owner is signed in and belongs to the selected project. |
| **Post-Conditions** | An invitation is recorded, and membership is granted immediately only when the invitee identity is already eligible. |
| **Trigger** | The Owner opens the invitation form. |
| **Basic Flows** | 1. SecureHub displays the project's member and invitation controls.<br>2. The Owner enters the invitee's email and selects a role.<br>3. SecureHub validates the request and creates an invitation.<br>4. If the invited identity already exists and is linked, SecureHub grants the selected project role.<br>5. SecureHub displays the invitation or membership result. |
| **Alternative Flows** | - If the Cognito identity has not signed in before, the invitation remains pending until the person registers or signs in with the invited verified email.<br>- In the current Cognito flow, invitations are not emailed automatically; the Owner must tell the invitee to register or sign in with that email.<br>- An invalid email, duplicate or otherwise rejected invitation is reported without granting unintended access.<br>- Non-Owners are denied this action. |
| **Special Requirements** | Invitations are not emailed automatically in the current Cognito flow; the Owner must tell the invitee to register or sign in with the invited email. |
| **Extension Points** | None. |

### UC-PRJ-05 — Change project member role

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-PRJ-05 |
| --- | --- |
| **Use Case Name** | Change project member role |
| **Brief Description** | Lets an Owner change a member’s role while preserving project ownership. |
| **Actors** | - Primary: Owner. |
| **Pre-Conditions** | The Owner is signed in; the target is a member of the same project. |
| **Post-Conditions** | The target member has the new project-scoped role, or the previous role remains unchanged. |
| **Trigger** | The Owner opens the role control for a project member. |
| **Basic Flows** | 1. SecureHub displays the current membership and role.<br>2. The Owner selects Viewer, Editor, or Owner for the target member.<br>3. SecureHub checks the request and confirms at least one Owner will remain.<br>4. SecureHub saves the role and applies the new permissions to subsequent requests. |
| **Alternative Flows** | - The Owner cannot demote themselves from Owner through this operation.<br>- SecureHub rejects a change that would leave the project without an Owner.<br>- A non-Owner or unknown member cannot be changed. |
| **Special Requirements** | Role changes are project scoped. SecureHub must retain at least one Owner in the project. |
| **Extension Points** | None. |

### UC-PRJ-06 — Remove member from project

*Draw.io page: Identity and Projects*

| **Use Case ID** | UC-PRJ-06 |
| --- | --- |
| **Use Case Name** | Remove member from project |
| **Brief Description** | Lets an Owner revoke a person’s access to the selected project. |
| **Actors** | - Primary: Owner. |
| **Pre-Conditions** | The Owner is signed in; the target is a member of the selected project. |
| **Post-Conditions** | The removed user no longer has access to that project; their membership in other projects is unaffected. |
| **Trigger** | The Owner selects Remove member. |
| **Basic Flows** | 1. SecureHub asks the Owner to confirm removal.<br>2. The Owner confirms.<br>3. SecureHub verifies that an Owner will remain and removes the target's project membership.<br>4. SecureHub stops the removed member from accessing the project and disables project-scoped Telegram delivery for them. |
| **Alternative Flows** | - An Owner cannot remove themselves through this operation.<br>- SecureHub rejects removal if it would leave no Owner.<br>- If the target is not a member, SecureHub reports that the member was not found. |
| **Special Requirements** | Removal affects only the selected project and must not leave it without an Owner. |
| **Extension Points** | None. |

### UC-SCN-01 — Add public GitHub repository

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-01 |
| --- | --- |
| **Use Case Name** | Add public GitHub repository |
| **Brief Description** | Registers a supported public GitHub repository as a SAST source for the project. |
| **Actors** | - Primary: Editor or Owner.<br>- Supporting: GitHub. |
| **Pre-Conditions** | The user has Editor or Owner access to the project; the repository is public and uses a supported GitHub HTTPS clone URL. |
| **Post-Conditions** | A valid public GitHub source is associated with the project. |
| **Trigger** | The user adds a repository source for SAST. |
| **Basic Flows** | 1. SecureHub displays repository source fields.<br>2. The user enters a public GitHub clone URL and selects or confirms the default branch.<br>3. SecureHub validates the URL and branch and identifies the canonical owner/repository name.<br>4. SecureHub stores the repository in the project.<br>5. The repository becomes available for SAST configurations. |
| **Alternative Flows** | - Unsupported hosts, malformed URLs, invalid branches, or an already connected repository are rejected with an explanation.<br>- If GitHub cannot provide branch information, the user must supply a valid branch or retry. |
| **Special Requirements** | The current integration supports public GitHub HTTPS clone URLs; private repositories and other hosts are outside this use case. |
| **Extension Points** | None. |

### UC-SCN-02 — Change configured repository branch

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-02 |
| --- | --- |
| **Use Case Name** | Change configured repository branch |
| **Brief Description** | Changes the branch used by future scans of a configured repository. |
| **Actors** | - Primary: Editor or Owner. |
| **Pre-Conditions** | The project has a configured SAST source and the user has Editor or Owner access. |
| **Post-Conditions** | The configuration points to the selected branch for future scans; completed scans remain unchanged. |
| **Trigger** | The user edits the branch for a repository or SAST configuration. |
| **Basic Flows** | 1. SecureHub displays the current repository and configured branch.<br>2. The user enters or selects another branch.<br>3. SecureHub validates and saves the branch selection.<br>4. Future scans use the saved branch. |
| **Alternative Flows** | If the branch is invalid or the repository cannot be updated, SecureHub reports the error and retains the prior setting. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-SCN-03 — Create or edit SAST configuration

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-03 |
| --- | --- |
| **Use Case Name** | Create or edit SAST configuration |
| **Brief Description** | Creates or updates a reusable SAST configuration linked to a repository and branch. |
| **Actors** | - Primary: Editor or Owner.<br>- Supporting: GitHub. |
| **Pre-Conditions** | The user has Editor or Owner access and a supported repository source is available. |
| **Post-Conditions** | A reusable SAST configuration exists or the selected configuration has been updated. |
| **Trigger** | The user chooses Add configuration or edits an existing SAST configuration. |
| **Basic Flows** | 1. SecureHub displays a blank form for a new configuration or preloads the selected configuration for editing.<br>2. The user enters a configuration name, selects the repository and branch, and sets the applicable run options.<br>3. The user saves the configuration.<br>4. SecureHub validates the fields and stores the SAST configuration separately from the repository identity.<br>5. SecureHub displays the saved configuration. |
| **Alternative Flows** | - Missing or invalid source details prevent saving and are identified to the user.<br>- A duplicate configuration for the same source in the project is rejected.<br>- If the user cancels, no changes are saved. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-SCN-04 — Create or edit DAST configuration

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-04 |
| --- | --- |
| **Use Case Name** | Create or edit DAST configuration |
| **Brief Description** | Creates or updates a reusable DAST configuration for an authorized website target. |
| **Actors** | - Primary: Editor or Owner.<br>- Supporting: Website under test. |
| **Pre-Conditions** | The user has Editor or Owner access and can identify a target website they are authorized to test. |
| **Post-Conditions** | A reusable DAST configuration exists or is updated with the user's authorization confirmation recorded. |
| **Trigger** | The user chooses Add configuration or edits an existing DAST configuration. |
| **Basic Flows** | 1. SecureHub displays a blank DAST form or preloads the selected configuration.<br>2. The user enters a configuration name and target URL.<br>3. SecureHub requires [UC-SCN-06 — Confirm authorization for DAST target](#uc-scn-06--confirm-authorization-for-dast-target).<br>4. The user configures applicable schedule and enabled settings and saves.<br>5. SecureHub validates the fields and stores the DAST configuration. |
| **Alternative Flows** | - If the target URL is invalid or authorization is not confirmed, SecureHub does not save the configuration.<br>- If the user cancels, no changes are saved. |
| **Special Requirements** | Authorization is recorded as a user confirmation; SecureHub does not independently prove target ownership. |
| **Extension Points** | None. |

### UC-SCN-05 — Manage scan schedule

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-05 |
| --- | --- |
| **Use Case Name** | Manage scan schedule |
| **Brief Description** | Sets whether a scan configuration runs on demand or on a recurring schedule. |
| **Actors** | - Primary: Editor or Owner. |
| **Pre-Conditions** | The user has Editor or Owner access and is creating or editing a scan configuration. |
| **Post-Conditions** | The configuration has the saved schedule; an automatic scan is created only when an enabled recurring schedule becomes due. |
| **Trigger** | The user changes the run frequency or schedule settings. |
| **Basic Flows** | 1. SecureHub displays the available schedule choices.<br>2. The user selects on-demand/manual or an available recurring frequency and supplies required timing details.<br>3. The user saves the configuration.<br>4. SecureHub stores the schedule and calculates the next due run when applicable.<br>5. For an enabled recurring schedule, SecureHub's internal scheduler starts a scan when it becomes due. |
| **Alternative Flows** | - Invalid schedule details are rejected and the existing schedule remains unchanged.<br>- A disabled configuration or on-demand schedule does not start automatically. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-SCN-06 — Confirm authorization for DAST target

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-06 |
| --- | --- |
| **Use Case Name** | Confirm authorization for DAST target |
| **Brief Description** | Records the user’s confirmation that they are authorized to scan a DAST target. |
| **Actors** | - Primary: Editor or Owner.<br>- Supporting: Website under test. |
| **Pre-Conditions** | The user is configuring a DAST target for a project. |
| **Post-Conditions** | The user's confirmation is recorded. This is an assertion by the user; it does not independently prove ownership or legal authorization. |
| **Trigger** | SecureHub asks the user to confirm permission to test the target. |
| **Basic Flows** | 1. SecureHub presents an authorization statement for the target URL.<br>2. The user confirms that they own the target or have permission to scan it.<br>3. SecureHub records that confirmation with the DAST configuration.<br>4. SecureHub allows the configuration to be saved. |
| **Alternative Flows** | If the user declines or leaves the confirmation unset, SecureHub blocks saving or running the DAST configuration. |
| **Special Requirements** | Authorization is a user assertion and does not independently establish legal ownership or permission. |
| **Extension Points** | None. |

### UC-SCN-07 — View scan configurations and schedules

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-07 |
| --- | --- |
| **Use Case Name** | View scan configurations and schedules |
| **Brief Description** | Shows the project’s saved scan configurations and schedules without changing them. |
| **Actors** | - Primary: Viewer, Editor, or Owner. |
| **Pre-Conditions** | The user is a member of the selected project. |
| **Post-Conditions** | The user has viewed the current configuration list; no configuration changes. |
| **Trigger** | The user opens the Scans page. |
| **Basic Flows** | 1. SecureHub retrieves the project's saved SAST and DAST configurations.<br>2. SecureHub displays each configuration's name, source or target, type, schedule, and available actions.<br>3. The user may open a configuration to inspect its settings. |
| **Alternative Flows** | If no configurations exist, SecureHub displays an empty state. If retrieval fails, SecureHub displays an error. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-SCN-08 — Delete scan configuration

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-08 |
| --- | --- |
| **Use Case Name** | Delete scan configuration |
| **Brief Description** | Removes a saved configuration so it cannot be used to start future scans. |
| **Actors** | - Primary: Editor or Owner. |
| **Pre-Conditions** | The user has Editor or Owner access and the configuration belongs to the selected project. |
| **Post-Conditions** | The deleted configuration is no longer available to start future scans. |
| **Trigger** | The user selects Delete for a saved configuration. |
| **Basic Flows** | 1. SecureHub asks the user to confirm deletion.<br>2. The user confirms.<br>3. SecureHub removes the reusable configuration from the project.<br>4. SecureHub refreshes the configuration list. |
| **Alternative Flows** | If the user cancels, the configuration remains. If the configuration cannot be found or deleted, SecureHub reports the error. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-SCN-09 — Run SAST scan

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-09 |
| --- | --- |
| **Use Case Name** | Run SAST scan |
| **Brief Description** | Submits a SAST scan request for a configured GitHub repository and branch. |
| **Actors** | - Primary: Editor or Owner.<br>- Supporting: GitHub. |
| **Pre-Conditions** | The user has Editor or Owner access and a valid SAST configuration or repository and branch. |
| **Post-Conditions** | SecureHub records the accepted scan request and shows its initial queued status. |
| **Trigger** | The user selects Run for a SAST configuration. |
| **Basic Flows** | 1. SecureHub validates project access, repository, and branch.<br>2. SecureHub records the scan request and queues it for processing.<br>3. SecureHub shows the queued scan in the project’s scan history. |
| **Alternative Flows** | - If validation or submission fails, SecureHub displays an error without confirming a new scan.<br>- If SecureHub receives a duplicate request with the same idempotency key, it does not create another scan. |
| **Special Requirements** | Execution continues asynchronously. UC-SCN-12 covers progress and the final status, including failures. UC-SCN-13 covers available results. |
| **Extension Points** | None. |

### UC-SCN-10 — Run DAST scan

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-10 |
| --- | --- |
| **Use Case Name** | Run DAST scan |
| **Brief Description** | Submits a DAST scan request for a configured, authorized website target. |
| **Actors** | - Primary: Editor or Owner.<br>- Supporting: Website under test. |
| **Pre-Conditions** | The user has Editor or Owner access; the target is valid and the DAST configuration has authorization confirmed. |
| **Post-Conditions** | SecureHub records the accepted scan request and shows its initial queued status. |
| **Trigger** | The user selects Run for a DAST configuration. |
| **Basic Flows** | 1. SecureHub validates project access, target URL, and authorization confirmation.<br>2. SecureHub records the scan request and queues it for processing.<br>3. SecureHub shows the queued scan in the project’s scan history. |
| **Alternative Flows** | - If validation or submission fails, SecureHub displays an error without confirming a new scan.<br>- If SecureHub receives a duplicate request with the same idempotency key, it does not create another scan. |
| **Special Requirements** | Execution continues asynchronously. UC-SCN-12 covers progress and the final status, including failures. UC-SCN-13 covers available results. |
| **Extension Points** | None. |

### UC-SCN-11 — Cancel scan

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-11 |
| --- | --- |
| **Use Case Name** | Cancel scan |
| **Brief Description** | Requests cancellation of a queued or running scan. |
| **Actors** | - Primary: Editor or Owner. |
| **Pre-Conditions** | The user has Editor or Owner access and the scan is queued or running. |
| **Post-Conditions** | Cancellation is requested and the scan eventually reaches a terminal state, or the user is informed that it was already terminal. |
| **Trigger** | The user selects Cancel for a scan. |
| **Basic Flows** | 1. SecureHub verifies the user's project access and the scan's state.<br>2. SecureHub records a cancellation request.<br>3. The scan orchestration components stop or prevent further work when they observe the request.<br>4. SecureHub displays the resulting terminal status. |
| **Alternative Flows** | - A scan that has already completed or failed cannot be cancelled; SecureHub reports its current status.<br>- Cancellation is asynchronous and may not take effect immediately while a worker is stopping. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-SCN-12 — View scan status and history

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-12 |
| --- | --- |
| **Use Case Name** | View scan status and history |
| **Brief Description** | Shows the status and recent history of scans in the selected project. |
| **Actors** | - Primary: Viewer, Editor, or Owner. |
| **Pre-Conditions** | The user is a member of the project. |
| **Post-Conditions** | The user has viewed scan information; no scan state is changed. |
| **Trigger** | The user opens Scan history or selects a scan. |
| **Basic Flows** | 1. SecureHub retrieves the project's available scan records.<br>2. SecureHub displays scan type, target, creation time, current or final status, and finding count where available.<br>3. The user filters or sorts the loaded history and selects a scan to inspect.<br>4. SecureHub refreshes status while a scan is active. |
| **Alternative Flows** | If there are no scans, SecureHub displays an empty state. If the history request fails, SecureHub displays an error and allows retry. The visible history may be limited to the most recent records returned by the API. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-SCN-13 — Inspect scan results and details

*Draw.io page: Scan Management*

| **Use Case ID** | UC-SCN-13 |
| --- | --- |
| **Use Case Name** | Inspect scan results and details |
| **Brief Description** | Shows the selected scan’s details and available results. |
| **Actors** | - Primary: Viewer, Editor, or Owner. |
| **Pre-Conditions** | The user is a member of the project and a scan record is available. |
| **Post-Conditions** | The user has inspected available scan results; no result is changed. |
| **Trigger** | The user opens a scan's detail view or its findings. |
| **Basic Flows** | 1. SecureHub displays the scan's target, type, status, timing, and result summary.<br>2. When findings exist, SecureHub displays the findings associated with the scan.<br>3. The user opens a finding to inspect its evidence using [UC-FND-02 — View finding details, evidence, and saved AI advice](#uc-fnd-02--view-finding-details-evidence-and-saved-ai-advice). |
| **Alternative Flows** | If results are still processing, SecureHub displays the current status. If the scan produced no normalized findings, SecureHub communicates that outcome. If details cannot be loaded, SecureHub displays an error. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-FND-01 — Search and filter findings

*Draw.io page: Findings and AI*

| **Use Case ID** | UC-FND-01 |
| --- | --- |
| **Use Case Name** | Search and filter findings |
| **Brief Description** | Searches and filters findings available to the project member. |
| **Actors** | - Primary: Viewer, Editor, or Owner. |
| **Pre-Conditions** | The user is a member of the project. |
| **Post-Conditions** | The visible findings match the current query and filters; the finding records are unchanged. |
| **Trigger** | The user opens the Findings page. |
| **Basic Flows** | 1. SecureHub retrieves the findings available for the project or selected scan.<br>2. The user searches finding titles, rules, or locations.<br>3. The user filters by scan type, severity, or review state and may sort the results.<br>4. SecureHub updates the visible list to match the selected criteria. |
| **Alternative Flows** | If no finding matches, SecureHub displays an empty result state and permits the user to clear filters. If the request fails, SecureHub displays an error. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-FND-02 — View finding details, evidence, and saved AI advice

*Draw.io page: Findings and AI*

| **Use Case ID** | UC-FND-02 |
| --- | --- |
| **Use Case Name** | View finding details, evidence, and saved AI advice |
| **Brief Description** | Shows a finding’s details, scanner evidence, and any saved AI advice. |
| **Actors** | - Primary: Viewer, Editor, or Owner. |
| **Pre-Conditions** | The user is a member of the project and the finding is available. |
| **Post-Conditions** | The user has viewed the finding; viewing it does not change its review state. |
| **Trigger** | The user selects a finding from the list or a scan's results. |
| **Basic Flows** | 1. SecureHub loads the finding’s normalized scanner information.<br>2. SecureHub displays the available severity, title, rule or scanner details, location, evidence, and review information.<br>3. SecureHub shows any saved AI explanation separately as advisory content. |
| **Alternative Flows** | If evidence or saved analysis is absent, SecureHub indicates that no such content is available. If the finding was removed or is inaccessible, SecureHub reports that it cannot be loaded. |
| **Special Requirements** | None identified. |
| **Extension Points** | Request an AI explanation. UC-FND-04 runs when an Editor or Owner selects Explain with AI. |

### UC-FND-03 — Export filtered findings and analysis

*Draw.io page: Findings and AI*

| **Use Case ID** | UC-FND-03 |
| --- | --- |
| **Use Case Name** | Export filtered findings and analysis |
| **Brief Description** | Downloads an export of the filtered findings and available analysis. |
| **Actors** | - Primary: Viewer, Editor, or Owner. |
| **Pre-Conditions** | The user is a project member and the findings page has loaded. |
| **Post-Conditions** | An export file is downloaded; project records are unchanged. |
| **Trigger** | The user chooses an export format and starts an export. |
| **Basic Flows** | 1. The user applies any desired search and filters.<br>2. The user chooses an available export format.<br>3. SecureHub prepares the currently filtered findings with available scanner details, evidence, and saved AI advice.<br>4. SecureHub downloads the export to the user's device. |
| **Alternative Flows** | If no findings match the filters, SecureHub indicates that there is nothing to export. If export generation fails, SecureHub reports the failure and allows retry. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-FND-04 — Request new AI explanation

*Draw.io page: Findings and AI*

| **Use Case ID** | UC-FND-04 |
| --- | --- |
| **Use Case Name** | Request new AI explanation |
| **Brief Description** | Requests a new AI-generated explanation for a finding. |
| **Actors** | - Primary: Editor or Owner.<br>- Supporting: Configured AI model provider. |
| **Pre-Conditions** | The user has Editor or Owner access, the finding is available, and AI analysis is configured for the project or deployment. |
| **Post-Conditions** | An AI explanation is returned and made available as advisory content, or the user is informed that analysis failed. |
| **Trigger** | The user selects Explain with AI for a finding. |
| **Basic Flows** | 1. SecureHub gathers the finding context needed for an explanation.<br>2. SecureHub sends a bounded request to the configured AI provider.<br>3. The provider returns an explanation, such as security impact or remediation guidance.<br>4. SecureHub validates and presents the response as AI-generated advisory content.<br>5. The finding's authoritative scanner result and review state remain separate from the advice. |
| **Alternative Flows** | - If AI is not configured, unavailable, rate-limited, or returns unusable content, SecureHub displays an error and does not present a fabricated explanation.<br>- The user may retry when the service is available. |
| **Special Requirements** | AI output is advisory. It does not modify scanner evidence, finding state, or project permissions. |
| **Extension Points** | None. |

### UC-FND-05 — Change finding review state

*Draw.io page: Findings and AI*

| **Use Case ID** | UC-FND-05 |
| --- | --- |
| **Use Case Name** | Change finding review state |
| **Brief Description** | Changes the review state of a finding. |
| **Actors** | - Primary: Editor or Owner. |
| **Pre-Conditions** | The user has Editor or Owner access and the finding is available. |
| **Post-Conditions** | The finding has the selected review state, or its former state remains. |
| **Trigger** | The user selects a new review state, including accepting the finding. |
| **Basic Flows** | 1. SecureHub displays the finding's current review state.<br>2. The user selects a permitted new state.<br>3. SecureHub verifies the user's project role and saves the state change.<br>4. SecureHub refreshes the finding and its review history as available. |
| **Alternative Flows** | If the state is invalid or the finding is inaccessible, SecureHub rejects the change and retains the current state. Viewers cannot change review state. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-FND-06 — Assign reviewer

*Draw.io page: Findings and AI*

| **Use Case ID** | UC-FND-06 |
| --- | --- |
| **Use Case Name** | Assign reviewer |
| **Brief Description** | Assigns a project member to review a finding. |
| **Actors** | - Primary: Editor or Owner. |
| **Pre-Conditions** | The user has Editor or Owner access; the finding and project membership data are available. |
| **Post-Conditions** | The finding is assigned to the selected reviewer, or its previous assignment remains. |
| **Trigger** | The user selects a project member as reviewer or changes the current assignment. |
| **Basic Flows** | 1. SecureHub displays the finding's current assignee and eligible project members.<br>2. The user selects a reviewer.<br>3. SecureHub verifies the reviewer belongs to the project and saves the assignment.<br>4. SecureHub displays the updated assignee. |
| **Alternative Flows** | If the selected person is not an eligible project member, SecureHub rejects the assignment. If the finding cannot be updated, the previous assignment remains. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-NTF-01 — View notifications

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-01 |
| --- | --- |
| **Use Case Name** | View notifications |
| **Brief Description** | Shows notifications available to the signed-in project member. |
| **Actors** | - Primary: Project member (Viewer, Editor, or Owner). |
| **Pre-Conditions** | The user is signed in and has access to the selected project. |
| **Post-Conditions** | Notifications have been viewed; read status is unchanged unless the user separately marks items read. |
| **Trigger** | The user opens the notification panel or notification list. |
| **Basic Flows** | 1. SecureHub retrieves notifications visible to the user for the project.<br>2. SecureHub displays notification content and whether each item has been read.<br>3. The user opens a notification or follows its relevant project link. |
| **Alternative Flows** | If no notifications exist, SecureHub shows an empty state. If retrieval fails, SecureHub reports the error. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-NTF-02 — Mark notifications read

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-02 |
| --- | --- |
| **Use Case Name** | Mark notifications read |
| **Brief Description** | Marks one or more of the user’s notifications as read. |
| **Actors** | - Primary: Project member (Viewer, Editor, or Owner). |
| **Pre-Conditions** | The user can access the project's notifications. |
| **Post-Conditions** | The selected notification or notifications are marked read. |
| **Trigger** | The user marks one notification or all notifications as read. |
| **Basic Flows** | 1. The user selects Mark read for a notification or Mark all read.<br>2. SecureHub verifies ownership of the notification and updates its read state.<br>3. SecureHub refreshes the unread count and notification list. |
| **Alternative Flows** | If an item is unavailable or the update fails, SecureHub reports the failure and keeps the accurate current state. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-NTF-03 — Manage personal notification settings

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-03 |
| --- | --- |
| **Use Case Name** | Manage personal notification settings |
| **Brief Description** | Updates the user’s notification preferences for a project. |
| **Actors** | - Primary: Project member (Viewer, Editor, or Owner). |
| **Pre-Conditions** | The user is signed in and belongs to the project whose preferences are being changed. |
| **Post-Conditions** | The user's project-scoped notification preferences reflect the saved selections. |
| **Trigger** | The user opens notification settings. |
| **Basic Flows** | 1. SecureHub displays the user's notification preferences for the project.<br>2. The user enables or disables available notification options, including Telegram delivery when linked.<br>3. The user saves the preferences.<br>4. SecureHub stores the settings and confirms the update. |
| **Alternative Flows** | If saving fails, SecureHub reports the error and retains the last successfully saved settings. Telegram delivery cannot be used until a Telegram account is linked. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-NTF-04 — Connect Telegram account

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-04 |
| --- | --- |
| **Use Case Name** | Connect Telegram account |
| **Brief Description** | Starts linking the user’s Telegram account to the project. |
| **Actors** | - Primary: Project member (Viewer, Editor, or Owner).<br>- Supporting: Telegram Bot API. |
| **Pre-Conditions** | The user is signed in, belongs to the project, and Telegram integration is configured by the deployment. |
| **Post-Conditions** | The user's Telegram identity is linked to the project, or remains unlinked. |
| **Trigger** | The user selects Connect Telegram in personal notification settings. |
| **Basic Flows** | 1. SecureHub requests a short-lived link token for the user and project.<br>2. SecureHub displays a link that opens the configured Telegram bot.<br>3. The user opens the link in Telegram.<br>4. The user completes [UC-NTF-05 — Confirm account link in Telegram](#uc-ntf-05--confirm-account-link-in-telegram).<br>5. SecureHub displays the connected status. |
| **Alternative Flows** | If the bot is not configured or link creation fails, SecureHub reports that the account cannot currently be connected. If the token expires before confirmation, the user requests a new link. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-NTF-05 — Confirm account link in Telegram

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-05 |
| --- | --- |
| **Use Case Name** | Confirm account link in Telegram |
| **Brief Description** | Completes Telegram account linking using a valid, short-lived link token. |
| **Actors** | - Primary: Project member.<br>- Supporting: Telegram Bot API. |
| **Pre-Conditions** | The user requested a Telegram link and has a valid, unused link token. |
| **Post-Conditions** | A valid Telegram chat is linked to the user, or no link is created. |
| **Trigger** | The user opens the bot deep link and starts the bot with the supplied token. |
| **Basic Flows** | 1. Telegram sends the start message and token to SecureHub's bot integration.<br>2. SecureHub validates the token and its expiry.<br>3. SecureHub associates the Telegram chat with the requesting user and project.<br>4. The bot confirms that linking succeeded. |
| **Alternative Flows** | An invalid, expired, or already-used token is rejected. The user must return to SecureHub and request another link. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-NTF-06 — Disconnect Telegram account

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-06 |
| --- | --- |
| **Use Case Name** | Disconnect Telegram account |
| **Brief Description** | Disconnects the user’s Telegram account from the project. |
| **Actors** | - Primary: Project member (Viewer, Editor, or Owner). |
| **Pre-Conditions** | The user is signed in and has a Telegram connection for the project. |
| **Post-Conditions** | Telegram bot access and notifications for that project are no longer linked to the user. |
| **Trigger** | The user selects Disconnect Telegram. |
| **Basic Flows** | 1. SecureHub asks the user to confirm disconnection.<br>2. The user confirms.<br>3. SecureHub removes the project-scoped Telegram connection.<br>4. SecureHub displays the disconnected status. |
| **Alternative Flows** | If the user cancels, the link remains. If the connection is already absent, SecureHub displays the current disconnected state. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-NTF-07 — Receive Telegram notifications

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-07 |
| --- | --- |
| **Use Case Name** | Receive Telegram notifications |
| **Brief Description** | Delivers eligible project notifications to a linked Telegram chat. |
| **Actors** | - Primary: Linked project member as recipient.<br>- Supporting: Telegram Bot API. |
| **Pre-Conditions** | The member has linked Telegram and enabled the relevant notification preference. |
| **Post-Conditions** | The notification is delivered or its delivery outcome is recorded for operational handling. |
| **Trigger** | A project event generates a notification eligible for Telegram delivery. |
| **Basic Flows** | 1. SecureHub checks the recipient's project access and notification preferences.<br>2. SecureHub prepares the notification message.<br>3. SecureHub sends the message through the Telegram Bot API.<br>4. Telegram delivers the message to the linked chat. |
| **Alternative Flows** | If Telegram is disconnected, the preference is disabled, or the API is unavailable, SecureHub does not report a successful delivery; delivery may be skipped or retried according to system processing. |
| **Special Requirements** | Telegram delivery can be skipped or retried when the recipient is disconnected, preferences disable delivery, or the API is unavailable. |
| **Extension Points** | None. |

### UC-NTF-08 — Ask bot about scans and findings

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-08 |
| --- | --- |
| **Use Case Name** | Ask bot about scans and findings |
| **Brief Description** | Answers a linked user’s Telegram questions about accessible scans and findings. |
| **Actors** | - Primary: Linked project member.<br>- Supporting: Telegram Bot API. |
| **Pre-Conditions** | The user has linked Telegram and has access to the project being queried. |
| **Post-Conditions** | The user receives information within their project permissions; no project data is changed. |
| **Trigger** | The user sends a scan or findings question to the SecureHub bot. |
| **Basic Flows** | 1. Telegram forwards the user's message to SecureHub.<br>2. SecureHub identifies the linked user and resolves the project scope.<br>3. SecureHub retrieves relevant scan or finding information the user can access.<br>4. The bot returns a concise answer or summary. |
| **Alternative Flows** | - If the project is ambiguous, the bot asks the user to clarify.<br>- If no accessible scan or finding data exists, the bot explains that it cannot find a matching result.<br>- If the account is not linked or the user lacks project access, SecureHub refuses the request. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

### UC-NTF-09 — Ask the Telegram bot to explain scan findings

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-09 |
| --- | --- |
| **Use Case Name** | Ask the Telegram bot to explain scan findings |
| **Brief Description** | Asks for an AI explanation of findings from the latest scan available to the linked user. |
| **Actors** | - Primary: Linked project member.<br>- Supporting: Telegram Bot API and configured AI model provider. |
| **Pre-Conditions** | The user has linked their Telegram account and has access to a project. The AI provider is configured. |
| **Post-Conditions** | The user receives an advisory explanation in Telegram. The scan and finding records remain unchanged. |
| **Trigger** | The user sends a message asking the bot to explain findings or suggest what to fix. |
| **Basic Flows** | 1. Telegram forwards the message to SecureHub.<br>2. SecureHub identifies the linked user and resolves the accessible project context.<br>3. SecureHub retrieves the latest scan in that scope and prepares a bounded set of its findings for the configured AI provider.<br>4. The bot sends the AI explanation to the user in Telegram. |
| **Alternative Flows** | - If the Telegram account is unlinked, the bot prompts the user to link it.<br>- If no accessible scan exists, the bot reports that no scan is available.<br>- If the AI request fails, the bot shows a scan summary and says the AI explanation is temporarily unavailable. |
| **Special Requirements** | AI advice is read-only. Verification status: implemented in the backend. A successful reply through the deployed Telegram bot remains to be verified. |
| **Extension Points** | None. |

### UC-NTF-10 — Start public GitHub scan through bot

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-10 |
| --- | --- |
| **Use Case Name** | Start public GitHub scan through bot |
| **Brief Description** | Queues a SAST scan for a supported public GitHub repository through Telegram. |
| **Actors** | - Primary: Editor or Owner.<br>- Supporting: Telegram Bot API and GitHub. |
| **Pre-Conditions** | The user has linked Telegram, has Editor or Owner access to the selected project, and provides a supported public GitHub repository. |
| **Post-Conditions** | A SAST scan is queued for an authorized project, or the user is told why it was not started. |
| **Trigger** | The user asks the bot to start a code scan for a public GitHub repository. |
| **Basic Flows** | 1. Telegram forwards the request to SecureHub.<br>2. SecureHub identifies the linked user, repository, and project.<br>3. If needed, the bot asks which project to use or requests missing repository information.<br>4. SecureHub verifies Editor or Owner access and validates the repository source.<br>5. SecureHub creates and queues a SAST scan request.<br>6. The bot confirms that the scan was queued and provides status guidance. |
| **Alternative Flows** | - Viewers and users without project access cannot start a scan.<br>- Unsupported/private repository sources or invalid requests are rejected.<br>- If the user has multiple possible projects, the bot requests clarification before queuing.<br>- If scan creation fails, the bot reports that no scan was queued. |
| **Special Requirements** | The scan request is asynchronous. Only supported public GitHub repositories can be started through this flow. |
| **Extension Points** | None. |

### UC-NTF-11 — Check scan status and recent history

*Draw.io page: Notifications and Telegram*

| **Use Case ID** | UC-NTF-11 |
| --- | --- |
| **Use Case Name** | Check scan status and recent history |
| **Brief Description** | Returns scan status or recent scan history through the Telegram bot. |
| **Actors** | - Primary: Linked project member.<br>- Supporting: Telegram Bot API. |
| **Pre-Conditions** | The user has linked Telegram and belongs to the project whose scan history is requested. |
| **Post-Conditions** | The user sees scan status or history within their project permissions; no scan is changed. |
| **Trigger** | The user asks the bot for scan status or recent history. |
| **Basic Flows** | 1. Telegram forwards the query to SecureHub.<br>2. SecureHub resolves the linked user and accessible project scope.<br>3. SecureHub retrieves the latest scan or a bounded recent history with status and finding counts where available.<br>4. The bot returns the result to the user. |
| **Alternative Flows** | If no accessible scans exist, the bot says that it could not find a scan. If the project is ambiguous, the bot asks for clarification. If the user lacks access, SecureHub does not expose the scan data. |
| **Special Requirements** | None identified. |
| **Extension Points** | None. |

## 7. Relationships between use cases

The detailed specifications follow the relationships shown in the PlantUML diagrams:

- **Complete sign-in challenge extends Sign in** only when Cognito requests a challenge.
- **Create or edit DAST configuration includes Confirm authorization for DAST target** because confirmation is required to save the configuration.
- **Request new AI explanation extends View finding details** when the user chooses Explain with AI.
- **Connect Telegram account includes Confirm account link in Telegram** to complete the linking flow.
- Google sign-in is an alternative flow within Sign in through Cognito.

## 8. Deployment and verification notes

1. **DAST target authorization.** SecureHub records the user’s confirmation of permission to test the target.
2. **Project invitations.** The Owner tells the invitee to register or sign in with the invited verified email. SecureHub records the invitation for that address.
3. **On-demand scans.** SecureHub queues execution and shows processing outcomes in scan history.
4. **Finding explanations.** Viewers can read saved advice. Editors and Owners can request a new explanation.
5. **Telegram AI explanations.** UC-NTF-09 describes the implemented flow. Verification through the deployed bot is pending.

## 9. Diagram cross-reference

The page names below match the tabs in SecureHub_Use-Cases.drawio. The page shown under each use case heading is its primary detailed diagram.

| Draw.io page | Use case specifications |
| --- | --- |
| Overview | Summarizes user goals from the four detailed pages. Refer to those pages for individual use case IDs. |
| Identity and Projects | UC-ID-01–UC-ID-05 and UC-PRJ-01–UC-PRJ-06 |
| Scan Management | UC-SCN-01–UC-SCN-13 |
| Findings and AI | UC-FND-01–UC-FND-06 |
| Notifications and Telegram | UC-NTF-01–UC-NTF-11 |
| Misuse case | Links misuse cases to affected user goals. Affected use cases keep their IDs on the detailed pages above. |

## 10. Implementation references

The specifications were checked against the current code and project access tests, including:

- `backend/domains/authentication/`
- `backend/domains/projects/`
- `backend/domains/scans/`
- `backend/domains/findings/`
- `backend/domains/ai_analysis/`
- `backend/domains/notifications/`
- `backend/domains/telegram/`
- `frontend/web/src/features/`
- `tests/unit/test_role_access_matrix.py`
- `openspec/specs/api/spec.md`
- `openspec/specs/scan-configurations/spec.md`
