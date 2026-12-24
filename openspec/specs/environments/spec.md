# environments Specification

## Purpose

Homologação and production, their data and how a version moves between them.

## Requirements

### Requirement: Isolated staging
Staging SHALL have its own database, queue and judge, use the payment provider's test environment, and admit only
people who are teachers in production.

#### Scenario: Student opens staging
- **WHEN** a student signed in to the portal calls staging
- **THEN** the system responds with 403

#### Scenario: Switching person
- **WHEN** a tester picks a person in staging
- **THEN** the system answers as that person

#### Scenario: Switching person in production
- **WHEN** the same cookie is sent to production
- **THEN** it is ignored

### Requirement: Own address
Each environment SHALL work at whatever address it is given, a path or a domain of its own, with the same build, and
SHALL say on every page when it is staging.

#### Scenario: Staging moves to its own domain
- **WHEN** staging is started with the address `/`
- **THEN** every link, file and API call works from the root of that domain

### Requirement: Test data
Staging SHALL be resettable to a known set of invented people and courses, plus the challenges from production.

#### Scenario: Personal data
- **WHEN** staging is reset
- **THEN** no production user, submission or class member is copied

### Requirement: Promotion
A push to main SHALL publish to staging only. Production SHALL receive, on request, a version that passed there.

#### Scenario: Version that never passed staging
- **WHEN** someone asks to publish a version that did not pass staging
- **THEN** the deploy is refused unless it is explicitly a rollback
