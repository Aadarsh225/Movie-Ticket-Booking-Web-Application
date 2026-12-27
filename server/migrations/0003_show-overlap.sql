ALTER TABLE "shows" ADD CONSTRAINT "shows_no_overlap"
  EXCLUDE USING gist ("screen_id" WITH =, tstzrange("starts_at", "screen_free_at") WITH &&);
