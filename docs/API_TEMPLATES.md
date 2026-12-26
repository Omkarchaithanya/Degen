# Degen Drive API templates

All Degen routes are mounted under `/api/degen`. Every request requires `X-Degen-Session` containing 16–256 characters matching the server’s allowed token pattern. The browser creates and reuses the token locally. JSON requests also send `Content-Type: application/json`.

## State

```http
GET /api/degen/state
X-Degen-Session: <workspace-token>
```

Returns `StateResponse`: workspace snapshot, seeded knowledge, allowed slots, and runtime flags. An untouched read opens demo defaults without creating previous history.

## Callback and interruption

```http
POST /api/degen/callback
Content-Type: application/json
X-Degen-Session: <workspace-token>

{"callerId":"priya"}
```

Starts or resumes the selected caller. `hangup` accepts an optional caller ID and saves the interrupted state:

```http
POST /api/degen/hangup
{"callerId":"priya"}
```

The active caller is used when the ID is omitted.

## Preferences

```http
POST /api/degen/preferences
{"callerId":"priya","preferences":{"time":"Evening","budget":"₹60,000","language":"English"}}
```

The implementation also accepts these preference fields at the top level. At least one of `time`, `budget`, or `language` must be supplied. An explicit empty string clears that field.

## Streaming turn

```http
POST /api/degen/turn
{"text":"What is the NEET fee with scholarship?"}
```

The response is `text/event-stream`. Events are separated by a blank line:

```text
data: {"type":"delta","text":"NEET fee is "}

data: {"type":"complete","state":{...},"message":{"id":"...","role":"agent",...}}
```

The selected caller must be connected. An error after headers are sent is emitted as `{"type":"error","error":"..."}`. The client must not treat a connection that ends without `complete` as a successful saved turn.

## Booking

```http
POST /api/degen/book
{"callerId":"priya","slot":"Thu 4:00 PM","confirmed":true}
```

The UI normally uses the active caller, who must be connected. The slot must be one of the seeded allowed slots. `confirmed` must be exactly `true`. Repeating the same caller/course/slot returns the existing internal booking. A second synthetic NEET booking is rejected and its blocked trace is persisted. The result includes `externalDelivery: false` and a message draft.

## Export

```http
GET /api/degen/export
X-Degen-Session: <workspace-token>
```

Returns a JSON export with `exportedAt` and the state response. It is an evidence snapshot, not a proof of live Moss or external delivery.

## Error shape

Validation and domain failures return JSON such as `{"error":"Explicit confirmation is required to book this demo."}`. Invalid or missing session headers return HTTP 400. A requested but unavailable database or unexpected service error returns an explicit server error; it must not be converted into a false saved state.
