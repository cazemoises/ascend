# payments Specification

## Purpose

Selling courses: prices, purchases, access and cancelling.

## Requirements

### Requirement: Priced courses
Teachers SHALL set a price of at least R$ 5,00 for a course, monthly or one-time. Without a price, or without payment
configured, the course SHALL offer "Pedir acesso" instead.

#### Scenario: Payment not configured
- **WHEN** a priced course is opened and the server has no payment key
- **THEN** the student can request access

### Requirement: Buying
A signed-in student without access SHALL be able to start a purchase with name and CPF and receive a payment page.
The system SHALL NOT store or log the name or the CPF.

#### Scenario: Double click
- **WHEN** a student starts the same purchase twice
- **THEN** both answers point to the same charge

#### Scenario: Invalid CPF
- **WHEN** the CPF check digits are wrong
- **THEN** the system responds with 422 and creates nothing

### Requirement: Access follows payment
Access SHALL open only after the provider confirms the payment when asked by the server. A paid month gives access until one month after
its due date plus 3 days. A one-time payment gives access without an end.

#### Scenario: Refund
- **WHEN** a payment is refunded and no other paid month remains
- **THEN** access ends

#### Scenario: Forged notification
- **WHEN** a webhook without the right token arrives
- **THEN** the system responds with 401 and changes nothing

#### Scenario: Notification for an unpaid charge
- **WHEN** an authentic webhook says a charge was paid and the provider says it was not
- **THEN** access stays closed

### Requirement: Cancelling
A student SHALL be able to cancel a monthly purchase and keep access until the paid period ends.

#### Scenario: Cancel after paying
- **WHEN** a student with a paid month cancels
- **THEN** no further charge is created and access stays until the last paid day

### Requirement: Abandoned purchases
The system SHALL cancel a purchase never paid after 7 days, or 30 days after its access ended.

#### Scenario: Never paid
- **WHEN** a purchase is 7 days old and has no payment
- **THEN** it is cancelled at the provider
