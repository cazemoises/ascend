## ADDED Requirements

### Requirement: Course-only challenge
A challenge marked as course-only SHALL be listed, shown and accept submissions only for teachers and for students
who can open a published lesson that uses it.

#### Scenario: Student without the course
- **WHEN** a student without access requests a course-only challenge or submits to it
- **THEN** the system responds with 404

#### Scenario: Ordinary challenge used by a course
- **WHEN** a challenge used by a lesson is not marked as course-only
- **THEN** every authenticated user still sees it
