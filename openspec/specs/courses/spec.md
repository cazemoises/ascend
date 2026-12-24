# courses Specification

## Purpose

Recorded courses: catalogue, lessons, drafts and progress.

## Requirements

### Requirement: Course catalog
The system SHALL list published courses to every authenticated user, saying whether they have access, and SHALL
list drafts only to teachers.

#### Scenario: Student without the course
- **WHEN** a student with no active membership lists courses
- **THEN** the course appears with `access: "locked"`

#### Scenario: Draft course
- **WHEN** a student requests an unpublished course
- **THEN** the system responds with 404

### Requirement: Course access
The system SHALL open a course's lessons to a student only while they belong to a class that includes it and their
membership has not expired. The last day counts, in São Paulo time.

#### Scenario: Membership ends today
- **WHEN** a member whose `expires_on` is today opens a lesson
- **THEN** the lesson opens

#### Scenario: Membership ended yesterday
- **WHEN** a member whose `expires_on` was yesterday opens a lesson or presses play
- **THEN** the system responds with 403

#### Scenario: Preview lesson
- **WHEN** a student without access opens a lesson marked as preview
- **THEN** the lesson opens, with its video

#### Scenario: Locked lesson leaks nothing
- **WHEN** a student without access requests the course
- **THEN** each lesson shows title, summary and length, and neither its notes nor its video

### Requirement: Lesson content
A lesson SHALL have a title and MAY have a summary, notes in Markdown, a video and an ordered list of exercises.
Each exercise is a challenge or a design case, and shows whether the student has solved it.

#### Scenario: Unpublished lesson
- **WHEN** a member opens an unpublished lesson of a published course
- **THEN** the system responds with 404

#### Scenario: Unknown video link
- **WHEN** a teacher saves a lesson with a link that is neither Google Drive nor YouTube
- **THEN** the system responds with 422 and saves nothing

### Requirement: Lesson quiz
A lesson MAY have its own questions, of two types: pick one, or put in order. The system SHALL check each try, answer a
wrong one with a reason or a hint, and SHALL NOT send the answer key before the student gets the question right. All the
questions of a lesson together count as one exercise.

#### Scenario: Marking is not answering
- **WHEN** a student marks an option or moves a piece
- **THEN** nothing is sent until they confirm

#### Scenario: Wrong order
- **WHEN** a student sends a sequence whose first two pieces are right and the third is not
- **THEN** the reply says how many are right, and the question stays open

#### Scenario: Answer key
- **WHEN** a student opens a lesson with a question they have not solved
- **THEN** the response has no answer and no explanation for it

#### Scenario: Locked lesson
- **WHEN** a student without access answers a question
- **THEN** the system responds with 403

### Requirement: Progress
The system SHALL let a student mark a lesson as done and undo it, and SHALL report lessons done and exercises
solved per course.

#### Scenario: Marking a locked lesson
- **WHEN** a student without access marks a lesson as done
- **THEN** the system responds with 403

### Requirement: Access request
A student without a published course SHALL be able to request it. Requesting again changes nothing.

#### Scenario: Already a member
- **WHEN** a student who has the course requests it
- **THEN** the system responds with 409

### Requirement: Drive access follows course access
The system SHALL give a student read access to a Drive video when they press play, and SHALL take it back within 15
minutes of losing the course.

#### Scenario: Membership expires
- **WHEN** a membership expires after the student watched a Drive video
- **THEN** the permission Ascend created is removed from the file

#### Scenario: Access given by hand
- **WHEN** the teacher shared the file with someone directly in Drive
- **THEN** the system never removes that permission

### Requirement: Shareable addresses
Every course, lesson and challenge SHALL have an address made of names, which opens that page directly for whoever may
see it. A lesson keeps its address when its title changes.

#### Scenario: Link sent to a classmate
- **WHEN** someone opens a lesson's address copied from another person's browser
- **THEN** that lesson opens, under the same access rules as always

#### Scenario: Address from before names
- **WHEN** someone opens an old address, with an id
- **THEN** the page opens and the address becomes the one with the name

### Requirement: Page open to everyone
A published course's page SHALL open without signing in, with its price (when it can be bought there), its lessons'
titles and the way to the free one. Nothing else of the course SHALL be readable before signing in.

#### Scenario: Someone receives the link
- **WHEN** a person without an account opens a course's address
- **THEN** they see the course, and buying or opening the free lesson takes them to sign in and back

### Requirement: Sign-in without Pangolin
At its own address the system SHALL identify people only by a session opened with their verified Google e-mail, and
SHALL ignore any identity sent in a header. A new account is always a student's.

#### Scenario: Forged header
- **WHEN** a request to the public address carries `Remote-Email`
- **THEN** it is treated as coming from nobody
