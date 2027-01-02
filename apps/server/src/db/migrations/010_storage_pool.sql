-- Photos no longer live in an account each event's owner connects. The super admin connects as many
-- Google Drive and MEGA accounts as they like, in the order they fill up, and every event shares them.
-- An event's photos can be spread over several accounts, so each photo remembers its own.

-- The accounts belong to the server now: they outlive whoever added them.
ALTER TABLE storage_connections RENAME COLUMN user_id TO added_by;
ALTER TABLE storage_connections ALTER COLUMN added_by DROP NOT NULL;
ALTER TABLE storage_connections DROP CONSTRAINT storage_connections_user_id_fkey;
ALTER TABLE storage_connections
  ADD CONSTRAINT storage_connections_added_by_fkey FOREIGN KEY (added_by) REFERENCES users ON DELETE SET NULL,
  -- 1 fills up first. NULL = someone's own account from before: its photos still open, nothing new goes there.
  ADD COLUMN position         int,
  -- When the first photo went in. From then on its place in the order is fixed.
  ADD COLUMN used_at          timestamptz,
  -- The most InFrame may keep in it. NULL = as much as fits.
  ADD COLUMN max_bytes        bigint CHECK (max_bytes > 0),
  -- What the account last said about itself. space_total NULL = it has no limit, or doesn't say.
  ADD COLUMN space_used       bigint,
  ADD COLUMN space_total      bigint,
  ADD COLUMN space_checked_at timestamptz,
  -- It refused a file for lack of room (left alone for an hour after that).
  ADD COLUMN full_at          timestamptz;

ALTER TABLE photos ADD COLUMN storage_connection_id uuid REFERENCES storage_connections ON DELETE RESTRICT;
UPDATE photos p SET storage_connection_id = e.storage_connection_id
  FROM events e WHERE e.id = p.event_id AND p.storage_file_id IS NOT NULL;
CREATE INDEX photos_storage_connection_idx ON photos (storage_connection_id);

-- Each event's folder in each account that holds some of its photos.
CREATE TABLE event_storage_folders (
  event_id      uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES storage_connections ON DELETE CASCADE,
  remote_id     text NOT NULL,
  -- InFrame made the folder, so it may be binned whole. A folder someone picked may hold other things.
  own           boolean NOT NULL DEFAULT true,
  PRIMARY KEY (event_id, connection_id)
);
INSERT INTO event_storage_folders (event_id, connection_id, remote_id, own)
  SELECT id, storage_connection_id, storage_folder_id, false FROM events
   WHERE storage_connection_id IS NOT NULL AND storage_folder_id IS NOT NULL;

-- The same for albums: a sub-folder of the event's folder.
CREATE TABLE album_storage_folders (
  folder_id     uuid NOT NULL REFERENCES folders ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES storage_connections ON DELETE CASCADE,
  remote_id     text NOT NULL,
  PRIMARY KEY (folder_id, connection_id)
);
INSERT INTO album_storage_folders (folder_id, connection_id, remote_id)
  SELECT f.id, e.storage_connection_id, f.storage_folder_id FROM folders f JOIN events e ON e.id = f.event_id
   WHERE e.storage_connection_id IS NOT NULL AND f.storage_folder_id IS NOT NULL;

-- The super admin's own accounts become the first ones of the shared list.
UPDATE storage_connections c SET position = o.n
  FROM (SELECT c2.id, row_number() OVER (ORDER BY c2.created_at, c2.id) AS n
          FROM storage_connections c2 JOIN users u ON u.id = c2.added_by AND u.is_admin) o
 WHERE o.id = c.id;
UPDATE storage_connections c SET used_at = x.first
  FROM (SELECT storage_connection_id AS id, min(created_at) AS first FROM photos
         WHERE storage_connection_id IS NOT NULL GROUP BY 1) x
 WHERE x.id = c.id;
-- A dropped connection used to count as "sign in again" for good. Give each one a fresh start: an
-- account whose sign-in really is refused is marked again at the next check.
UPDATE storage_connections SET status = 'ok', last_error = NULL WHERE position IS NOT NULL;

-- How much one event may hold. NULL = the server's usual limit (Admin → Photo storage).
ALTER TABLE events ADD COLUMN storage_max_bytes bigint CHECK (storage_max_bytes > 0);

-- Folders aren't scanned any more: photos only come in through InFrame.
UPDATE events SET sync_state = 'idle', sync_error = NULL;
COMMENT ON COLUMN events.storage_connection_id IS 'Unused since 010: see event_storage_folders.';
COMMENT ON COLUMN events.storage_folder_id IS 'Unused since 010: see event_storage_folders.';
COMMENT ON COLUMN folders.storage_folder_id IS 'Unused since 010: see album_storage_folders.';
