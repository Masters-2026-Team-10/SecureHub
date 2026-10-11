```plantuml
@startuml SecureHub_Lease_Recovery

title Worker Crash, Lease Recovery and Fencing

participant "Worker A" as A
participant "Worker B" as B
participant "Scan API" as Scan
database "Shared PostgreSQL" as DB
participant "Recovery Role" as Recovery
participant "Outbox Relay" as Relay
queue "RabbitMQ" as MQ

== Worker A claims the job ==

MQ -> A : Deliver ScannerJobRequested
A -> Scan : Claim job
Scan -> DB : Lock queued job; create attempt 1
Scan -> DB : fencing_counter = 17; lease = now + 60s
Scan --> A : attempt 1, token 17
A -> Scan : Heartbeat(token 17)
Scan -> DB : Verify attempt 1/token 17 and renew lease
Scan --> A : Lease active

== Worker A crashes ==

note over A
Worker A dies before submitting a result.
RabbitMQ may redeliver its unacknowledged message.
end note

MQ -> B : Redeliver original message
B -> Scan : Claim the same job
Scan -> DB : Check durable job state
DB --> Scan : Still RUNNING under attempt 1
Scan --> B : 409 not available
B -> MQ : ACK duplicate delivery

... attempt 1 lease expires ...

== Recovery schedules a new attempt ==

Recovery -> DB : Lock expired attempt rows (SKIP LOCKED)
Recovery -> DB : Mark attempt 1 TIMED_OUT
Recovery -> DB : Set job/request RETRY_WAIT
... retry delay elapses ...
Recovery -> DB : Set job QUEUED; insert new outbox event
Relay -> DB : Read due outbox event
Relay -> MQ : Publish ScannerJobRequested + confirm
MQ -> B : Deliver retry
B -> Scan : Claim job
Scan -> DB : Create attempt 2; fencing_counter = 18
Scan -> DB : Set RUNNING and new lease
Scan --> B : attempt 2, token 18

== Late result from Worker A ==

A -> Scan : Submit result with token 17
Scan -> DB : Compare attempt and fencing token
DB --> Scan : Current attempt is 2/token 18
Scan -> DB : Store raw JSON as LATE_SUPERSEDED
Scan --> A : accepted = false

B -> Scan : Submit result with token 18
Scan -> DB : Verify current attempt and unexpired lease
Scan -> DB : Store raw JSON as ACCEPTED;
Scan -> DB : enqueue FindingsIngestRequested
Scan --> B : Result persisted

note right of DB
PostgreSQL decides which attempt is authoritative.
RabbitMQ redelivery alone does not create a new attempt.
The Recovery role observes expired leases and schedules retries.
Late raw reports remain evidence but cannot overwrite accepted results.
end note

@enduml
```
