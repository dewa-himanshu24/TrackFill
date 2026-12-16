# Runbook

Rollback, rotate keys, replay a webhook, delete user data.

> Skeleton. Written in M7; nothing here is invented ahead of the work.

## Roll back a release

TODO (M7): written when this is built.

## Rotate secrets

TODO (M7): written when this is built.

## Replay a webhook

Every verified payment webhook is stored in `webhook_events`. To apply one again (after fixing how an event type is handled, say):

```bash
pnpm --filter @trackfill/api webhooks:replay <event-id>
```

The event id is Razorpay's (`x-razorpay-event-id`, also in the logs as `eventId`). Replaying is safe to repeat: an event applies only if it is not older than the subscription's last applied event, and a pass extends once. Against any database but local Docker, get approval first (PROMPT.md §0.1). Details: [api/webhooks.md](../api/webhooks.md).

## Handle a deletion request

TODO (M7): written when this is built.
