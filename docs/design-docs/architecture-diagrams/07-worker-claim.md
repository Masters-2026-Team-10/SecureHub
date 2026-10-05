```plantuml
@startuml SecureHub_JobClaim_Fencing

title Job Claim, Lease and Fencing Token

participant "Worker A" as A
participant "Scan Service" as Scan
database "scan_db" as DB
participant "Worker B" as B

== Initial claim ==

A -> Scan : POST /jobs/{id}/claim
Scan -> DB : CAS: state = QUEUED?
DB --> Scan : Yes

Scan -> DB : state = CLAIMED\nworker = A\nfencing_token = 17\nlease = now + 60s
DB --> Scan : Updated

Scan --> A : Claimed\nfencing_token = 17

A -> Scan : Heartbeat(token=17)
Scan -> DB : Validate token = 17
DB --> Scan : Valid
Scan -> DB : Extend lease
Scan --> A : Lease renewed

== Worker A becomes unavailable ==

note over A
Worker A hangs or crashes.
No more heartbeats.
end note

... lease expires ...

== Recovery ==

B -> Scan : Claim expired job
Scan -> DB : CAS: lease expired?

DB --> Scan : Yes

Scan -> DB : state = CLAIMED\nworker = B\nfencing_token = 18\nnew lease
DB --> Scan : Updated

Scan --> B : Claimed\nfencing_token = 18

== Stale worker resumes ==

A -> Scan : Complete job\nfencing_token = 17

Scan -> DB : Validate token = 17

DB --> Scan : Current token = 18

Scan --> A : REJECTED\nstale fencing token

B -> Scan : Complete job\nfencing_token = 18
Scan -> DB : Validate token = 18
DB --> Scan : Valid

Scan -> DB : state = COMPLETED
Scan --> B : Accepted

@enduml
```