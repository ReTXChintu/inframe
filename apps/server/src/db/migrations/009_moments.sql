-- What the redesigned phone app needs to tell a story: what's new since you
-- last looked, "You're in 6 new photos", and notifications people can tune.

-- When a photo became visible to everyone (an upload is created before it's
-- stored and has previews). "New since your last visit" counts from here.
ALTER TABLE photos ADD COLUMN ready_at timestamptz;
UPDATE photos SET ready_at = created_at WHERE status = 'ready';

-- The last time this member opened the event. NULL = not yet.
ALTER TABLE event_members ADD COLUMN last_seen_at timestamptz;

-- The batches grow three more counts, so one notification can say the best
-- thing it knows: photos you're in, photos your family is in, and your own
-- photos that finished adding.
ALTER TABLE photo_push_batches
  ADD COLUMN mine         integer NOT NULL DEFAULT 0,
  ADD COLUMN family       integer NOT NULL DEFAULT 0,
  ADD COLUMN own          integer NOT NULL DEFAULT 0,
  -- Who added them and which family members were found, to name them when it's just one.
  ADD COLUMN uploader_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN family_ids   uuid[] NOT NULL DEFAULT '{}';

-- What each person wants to hear about, in which voice, and when to stay
-- quiet. No row = the defaults. `kinds` only holds what was changed.
CREATE TABLE notification_prefs (
  user_id            uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  kinds              jsonb NOT NULL DEFAULT '{}',
  voice              text NOT NULL DEFAULT 'mix' CHECK (voice IN ('mix', 'cheeky', 'hinglish', 'coach')),
  quiet_on           boolean NOT NULL DEFAULT true,
  quiet_from         smallint NOT NULL DEFAULT 22 CHECK (quiet_from BETWEEN 0 AND 23),
  quiet_to           smallint NOT NULL DEFAULT 8 CHECK (quiet_to BETWEEN 0 AND 23),
  -- The phone's clock, minutes ahead of UTC. NULL (an older app) = unknown:
  -- no quiet hours and nothing sent at a set time of day.
  utc_offset_minutes smallint CHECK (utc_offset_minutes BETWEEN -720 AND 840),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- Notifications that came up during someone's quiet hours wait here until morning.
CREATE TABLE push_outbox (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  message    jsonb NOT NULL,
  send_after timestamptz NOT NULL
);
CREATE INDEX push_outbox_due_idx ON push_outbox (send_after);

-- Once-only notifications (a recap, a birthday a year on) that already went out.
CREATE TABLE push_sent (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind    text NOT NULL,
  ref     text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, ref)
);
