# class-recordings Specification

## Purpose

Who may watch the mentoring recordings.

## Requirements

### Requirement: Who sees mentoring recordings
Students SHALL see the mentoring recordings only while they are active members of a class that allows it. Students
that existed before this rule and were in no class SHALL be placed in a class named "Mentoria" that allows it.

#### Scenario: Course buyer
- **WHEN** a student whose only class does not allow recordings lists them or requests one by id
- **THEN** the list is empty and the file responds with 404

#### Scenario: Current mentoring student
- **WHEN** a student who existed before this rule and was in no class lists the recordings
- **THEN** the list is the same as before this change

#### Scenario: New person
- **WHEN** someone in no class lists the recordings
- **THEN** the list is empty

#### Scenario: Mentee buys a course
- **WHEN** a member of "Mentoria" buys a course
- **THEN** the recordings remain visible
