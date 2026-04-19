-- FortiLens v1.1: Cihaz/OS/MAC alanları eklendi
-- FortiGate srcname, osname, srcmac, srchwvendor, unauthusersource, service alanları

ALTER TABLE fortilens.logs ADD COLUMN IF NOT EXISTS src_name     String DEFAULT '';
ALTER TABLE fortilens.logs ADD COLUMN IF NOT EXISTS os_name      LowCardinality(String) DEFAULT '';
ALTER TABLE fortilens.logs ADD COLUMN IF NOT EXISTS os_version   String DEFAULT '';
ALTER TABLE fortilens.logs ADD COLUMN IF NOT EXISTS hw_vendor    LowCardinality(String) DEFAULT '';
ALTER TABLE fortilens.logs ADD COLUMN IF NOT EXISTS src_mac      String DEFAULT '';
ALTER TABLE fortilens.logs ADD COLUMN IF NOT EXISTS auth_source  LowCardinality(String) DEFAULT '';
ALTER TABLE fortilens.logs ADD COLUMN IF NOT EXISTS service_name LowCardinality(String) DEFAULT '';
