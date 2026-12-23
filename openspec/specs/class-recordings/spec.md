# class-recordings Specification

## Purpose

TBD - created by archiving change cursos-e-turmas. Update Purpose after archive.

## Requirements

### Requirement: Who sees mentoring recordings
A student who belongs to at least one class SHALL see the mentoring recordings only while an active membership is in
a class that allows it. A student in no class keeps seeing them.

#### Scenario: Course buyer
- **WHEN** a student whose only class does not allow recordings lists them or requests one by id
- **THEN** the list is empty and the file responds with 404

#### Scenario: Current mentoring student
- **WHEN** a student who is in no class lists the recordings
- **THEN** the list is the same as before this change
