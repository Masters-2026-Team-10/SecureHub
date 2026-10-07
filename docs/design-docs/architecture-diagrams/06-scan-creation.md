```plantuml
@startuml SecureHub_ScanCreation_Outbox

title Scan Creation and Transactional Outbox

actor User
participant "API Gateway" as Gateway
participant "Scan Service" as Scan
database "scan_db" as DB
participant "Outbox Relay" as Relay
queue "RabbitMQ" as MQ
participant "SAST/DAST Worker" as Worker

User -> Gateway : POST /projects/{id}/scans
Gateway -> Scan : Create scan

Scan -> Scan : Authorize user\nValidate configuration

Scan -> DB : BEGIN TRANSACTION
Scan -> DB : INSERT scan\nstate = QUEUED
Scan -> DB : INSERT job
Scan -> DB : INSERT outbox event
Scan -> DB : COMMIT

DB --> Scan : Commit successful
Scan --> Gateway : 202 Accepted\nscan_id
Gateway --> User : Scan queued

== Asynchronous publication ==

Relay -> DB : Read unpublished outbox events
DB --> Relay : ScanCreated event

Relay -> MQ : Publish job
MQ --> Relay : Publish confirmed

Relay -> DB : Mark outbox event published

== Worker receives job ==

MQ -> Worker : Deliver job
Worker -> Scan : Claim job

@enduml
```