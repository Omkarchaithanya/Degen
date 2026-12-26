# Degen Drive decision flow

## Callback start

1. Validate `X-Degen-Session`.
2. Load the workspace by hashed session.
3. Resolve the requested caller.
4. Mark any other connected caller interrupted.
5. Set the selected caller to `connected` and increment attempts.
6. If messages exist, set the next step to resume the saved conversation. Otherwise ask what the caller needs.
7. Persist the state and record read/write trace entries.

## Turn decision

```text
caller turn
  -> validate text and active caller
  -> append caller message
  -> course-filtered knowledge lookup
      -> matching fee/demo record
          -> Moss configured?
              -> yes: stream Moss with caller memory and sources
                  -> success: moss receipt with TTFT/retrieval header
                  -> error: deterministic fallback receipt with error
              -> no: deterministic local receipt, TTFT null
      -> no matching record
          -> deterministic escalation response
  -> append agent message and receipt
  -> set next step
  -> persist snapshot and emit complete event
```

Moss receives only the caller’s recent messages, course, preferences, filtered sources, and current question. It is instructed to avoid unsupported claims. The local path uses the same source boundary and explicitly says when admissions must verify an unanswered question.

## Booking decision

```text
request slot
  -> validate allowed slot
  -> require confirmed === true
      -> false: reject; no booking write
      -> true: check synthetic capacity
          -> identical caller/course/slot exists: return existing booking
          -> synthetic NEET seat already held: reject with conflict
          -> otherwise: write internal booking + message draft
```

A booking is not an external calendar event and does not send WhatsApp. The trace records reads, writes, blocked decisions, and the fact that external delivery was not attempted.

## Interruption and recovery

`hangup` marks the active caller `interrupted` and changes the next step to resume from saved transcript and decisions. A later `callback` uses the same caller ID and existing messages. `localReply` adds a welcome-back prefix when the caller has a saved interrupted/resume state. Switching callers changes the active ID and keeps each caller’s messages separate.

## Escalation rules

Unknown topics, missing source records, unavailable Moss, unsupported browser speech, and blocked permission are visible states. They do not become invented facts or hidden successes. The user can type when voice is unavailable and can inspect receipts and trace entries after each persisted turn.
