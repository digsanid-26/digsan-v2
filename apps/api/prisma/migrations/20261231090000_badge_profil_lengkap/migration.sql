-- AKUN-03 hook — badge «Profil Lengkap»: syarat skor kelengkapan akun >= 90.
-- Ambang 90 dipilih jujur: memungkinkan satu komponen kecil belum terisi
-- (mis. hobi) tanpa mengkhianati makna «lengkap»; 100 akan menuntut mutlak
-- semuanya termasuk verifikasi telepon & koneksi kinship — terlalu berat
-- untuk sebuah badge apresiasi. Angka ini keputusan produk yang dapat disesuaikan.
-- Idempoten: aman dijalankan berulang.

INSERT INTO badges (id, name, description, icon, category, tier, max_tree_limit)
VALUES (
  'badge-profil-lengkap',
  'Profil Lengkap',
  'Melengkapi akun hingga skor kelengkapan minimal 90 — identitas yang terisi layak dipercaya.',
  'badge-check',
  'general',
  'silver',
  NULL
)
ON CONFLICT (name) DO NOTHING;

-- requirement mengikuti id badge yang benar-benar ada (bila badge sudah
-- ter-seed dengan id lain, tetap tersambung dengan benar)
INSERT INTO badge_requirements (id, badge_id, type, value, metadata)
SELECT 'req-profil-lengkap-90', b.id, 'completeness_score', 90, NULL
FROM badges b
WHERE b.name = 'Profil Lengkap'
  AND NOT EXISTS (SELECT 1 FROM badge_requirements WHERE id = 'req-profil-lengkap-90');
