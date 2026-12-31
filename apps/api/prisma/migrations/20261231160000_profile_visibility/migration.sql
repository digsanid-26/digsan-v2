-- Konvergensi visibilitas profil ke server-side.
-- Peta {bidang: PUBLIC|FAMILY}; null = bawaan (lihat komentar skema:
-- birthDate/birthPlace bawaan FAMILY, lainnya PUBLIC — mengikuti perilaku
-- efektif lama agar tidak ada regresi privasi dalam dua arah).
ALTER TABLE "users" ADD COLUMN "profile_visibility" JSONB;
