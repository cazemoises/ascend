# classes Specification

## Purpose

TBD - created by archiving change cursos-e-turmas. Update Purpose after archive.

## Requirements

### Requirement: Manage classes
Teachers SHALL be able to create, rename and delete classes, choose the courses each one includes, and decide
whether it sees the mentoring recordings. Students SHALL get 403 on every class route.

#### Scenario: Student calls a class route
- **WHEN** a student lists or changes classes, members or requests
- **THEN** the system responds with 403

### Requirement: Manage members
Teachers SHALL add members by e-mail, before or after their first login, with an optional last day.

#### Scenario: Several e-mails at once
- **WHEN** a teacher adds a list containing an invalid address
- **THEN** the system responds with 422 naming it, and adds nobody

#### Scenario: Renewing
- **WHEN** a teacher adds an existing member with a new last day
- **THEN** the last day is replaced

### Requirement: Approve requests
Teachers SHALL see pending requests and approve each into a class, with an optional last day, or dismiss it.

#### Scenario: Class without the course
- **WHEN** a teacher approves a request into a class that does not include the course
- **THEN** the system responds with 422 and the request stays pending
