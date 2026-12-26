# Degen Drive mental model

Think of Degen Drive as a small operator console with four related records.

**Queue:** a synthetic caller is waiting for a callback. Selecting a caller changes the active context, not the caller’s underlying history.

**Memory:** preferences and prior messages belong to the caller. They survive a hangup and can influence the next response. They are scoped to the anonymous browser workspace.

**Evidence:** every agent message carries a mode and source receipt. Moss has a first-token measurement only when a live delta arrives. Local rules show lookup and processing separately.

**Trace:** each read, write, and blocked policy decision is visible. Booking is a write only after an explicit confirmation, and the saved result is internal.

The three theme proofs are layers of this same workflow. Browser voice is the input/output surface. Personal Agents is caller-scoped memory. Long-Horizon Agents is the persisted interruption and booking path. The themes should not be presented as three disconnected products.

When reading the UI, ask four questions: Which caller is active? What source supports this answer? What action is allowed next? What has actually been persisted? If a value is absent, the correct state is unknown, pending, blocked, or not connected—not a confident claim.

A healthy walkthrough starts with synthetic data, keeps the demo label visible, shows the local or Moss mode, interrupts once, resumes the same caller, confirms one internal booking, and exports the evidence. It does not imply that a browser demo placed a phone call or delivered a message.
