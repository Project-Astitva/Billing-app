-- Every bill prints the same header: Project Astitva's logo, name, address, phone and email.
-- The app reads it from Astitva's row; this only makes the copies in the Cosmox and Akshar rows
-- match, so the database doesn't still say "PROJECT COSMOX" / "PROJECT AKSHAR" there.
-- Their bank details, PAN, QR, terms and bill numbers are not touched. GSTIN stays empty.
UPDATE "business_settings" AS o
SET "name"         = a."name",
    "address"      = a."address",
    "city"         = a."city",
    "state"        = a."state",
    "state_code"   = a."state_code",
    "pincode"      = a."pincode",
    "phone"        = a."phone",
    "email"        = a."email",
    "logo_path"    = a."logo_path",
    "logo_version" = a."logo_version"
FROM "business_settings" AS a
WHERE a."account" = 'astitva'
  AND o."account" <> 'astitva';
