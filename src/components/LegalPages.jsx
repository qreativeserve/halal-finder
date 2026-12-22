import {
  ArrowLeft,
  ShieldCheck,
  FileText,
  Trash2,
  AlertTriangle,
} from 'lucide-react';

const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || 'support@halalfinder.app';

export default function LegalPages({
  path,
  lang,
  onToggleLang,
  onNavigate,
}) {
  const isId = lang === 'id';
  const normalizedPath = (path || '/privacy').toLowerCase().replace(/\/+$/, '');
  const activePage =
    normalizedPath === '/terms'
      ? 'terms'
      : normalizedPath === '/delete-account'
      ? 'delete-account'
      : 'privacy';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      {/* Header Navigasi */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate?.('/')}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isId ? 'Kembali ke Peta' : 'Back to Map'}</span>
            </button>
            <span className="font-extrabold text-sm text-emerald-700 truncate">
              Halal Finder
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleLang}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
          >
            {isId ? 'EN' : 'ID'}
          </button>
        </div>

        {/* Sub-navigasi Halaman Legal */}
        <div className="max-w-3xl mx-auto flex items-center gap-1.5 mt-2.5 overflow-x-auto no-scrollbar">
          {[
            {
              id: 'privacy',
              path: '/privacy',
              icon: ShieldCheck,
              label: isId ? 'Kebijakan Privasi' : 'Privacy Policy',
            },
            {
              id: 'terms',
              path: '/terms',
              icon: FileText,
              label: isId ? 'Ketentuan Layanan' : 'Terms of Service',
            },
            {
              id: 'delete-account',
              path: '/delete-account',
              icon: Trash2,
              label: isId ? 'Hapus Akun' : 'Delete Account',
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activePage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate?.(tab.path)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 border transition cursor-pointer shrink-0 ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Konten Utama */}
      <main className="flex-1 px-4 py-6 sm:py-8">
        <article className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-8 space-y-6 text-sm leading-relaxed text-slate-700">
          {activePage === 'privacy' && (
            <>
              <div className="border-b border-slate-100 pb-4 space-y-1">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  {isId
                    ? 'Kebijakan Privasi — Halal Finder'
                    : 'Privacy Policy — Halal Finder'}
                </h1>
                <p className="text-xs text-slate-500">
                  {isId
                    ? 'Terakhir diperbarui: Desember 2026 • https://halal-finder-rust.vercel.app'
                    : 'Last updated: December 2026 • https://halal-finder-rust.vercel.app'}
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId ? '1. Data yang Kami Kumpulkan' : '1. Data We Collect'}
                </h2>
                <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm">
                  <li>
                    <strong>
                      {isId ? 'Data Akun (Opsional):' : 'Account Data (Optional):'}
                    </strong>{' '}
                    {isId
                      ? 'Anda dapat menjelajahi peta tanpa login. Jika Anda masuk melalui Google OAuth atau email (Supabase Auth), kami menyimpan nama tampilan, alamat email, dan foto profil Anda.'
                      : 'You can browse the map without signing in. If you sign in via Google OAuth or email (Supabase Auth), we store your display name, email address, and profile photo.'}
                  </li>
                  <li>
                    <strong>
                      {isId
                        ? 'Konten Kontribusi Pengguna:'
                        : 'User-Submitted Content:'}
                    </strong>{' '}
                    {isId
                      ? 'Usulan restoran halal, ulasan & foto bukti, laporan pembaruan/penyalahgunaan, konfirmasi verifikasi, serta tautan atau gambar QR tip sukarela yang Anda unggah secara sadar.'
                      : 'Restaurant submissions, reviews & proof photos, update/abuse reports, verification confirmations, and optional tip links or QR images you choose to upload.'}
                  </li>
                  <li>
                    <strong>
                      {isId ? 'Lokasi Perangkat:' : 'Device Location:'}
                    </strong>{' '}
                    {isId
                      ? 'Izin lokasi hanya diminta saat Anda menekan tombol "Near Me" atau tombol GPS di form tambah tempat. Koordinat diproses sementara di perangkat untuk mengurutkan jarak dan tidak dilacak di latar belakang.'
                      : 'Location permission is requested only when you tap "Near Me" or the GPS picker button. Coordinates are processed temporarily on your device to sort distances and are never tracked in the background.'}
                  </li>
                  <li>
                    <strong>
                      {isId
                        ? 'Penyimpanan Lokal Browser:'
                        : 'Local Browser Storage:'}
                    </strong>{' '}
                    {isId
                      ? 'Kami menggunakan IndexedDB dan localStorage untuk menyimpan cache data peta agar ringan/cepat, daftar spot tersimpan, serta preferensi bahasa.'
                      : 'We use IndexedDB and localStorage to cache map data for fast offline-friendly performance, saved spots, and language preferences.'}
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId ? '2. Layanan Pihak Ketiga' : '2. Third-Party Services'}
                </h2>
                <p className="text-xs sm:text-sm">
                  {isId
                    ? 'Halal Finder memanfaatkan layanan berikut untuk menjalankan fitur aplikasi: Supabase (database, autentikasi, dan penyimpanan gambar), Google OAuth (login akun), Vercel (hosting web), OpenStreetMap / Nominatim / Overpass API & Leaflet tile provider (tampilan peta, deteksi alamat, dan pencarian masjid terdekat), serta tautan eksternal opsional seperti Google Maps, Apple Maps, Ko-fi, dan PayPal.'
                    : 'Halal Finder uses the following services: Supabase (database, authentication, and image storage), Google OAuth (sign-in), Vercel (web hosting), OpenStreetMap / Nominatim / Overpass API & Leaflet tile providers (map tiles, address lookup, and nearby mosques), plus optional external links such as Google Maps, Apple Maps, Ko-fi, and PayPal.'}
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId
                    ? '3. Hak Pengguna & Penghapusan Akun'
                    : '3. Your Rights & Account Deletion'}
                </h2>
                <p className="text-xs sm:text-sm">
                  {isId
                    ? 'Anda dapat menghapus akun dan data pribadi Anda kapan saja langsung dari dalam aplikasi (Profil → Tip QR → Hapus Akun) atau melalui halaman '
                    : 'You can delete your account and personal data anytime directly inside the app (Profile → Tip QR → Delete Account) or via '}
                  <button
                    type="button"
                    onClick={() => onNavigate?.('/delete-account')}
                    className="text-emerald-700 font-bold underline cursor-pointer"
                  >
                    /delete-account
                  </button>
                  .
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId ? '4. Kontak Developer' : '4. Developer Contact'}
                </h2>
                <p className="text-xs sm:text-sm">
                  {isId
                    ? 'Jika Anda memiliki pertanyaan terkait privasi, keamanan data, atau permintaan penghapusan data manual, hubungi kami melalui email: '
                    : 'If you have any questions about privacy, data security, or manual data deletion requests, please contact us at: '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="text-emerald-700 font-bold underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </section>
            </>
          )}

          {activePage === 'terms' && (
            <>
              <div className="border-b border-slate-100 pb-4 space-y-1">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  {isId
                    ? 'Ketentuan Layanan — Halal Finder'
                    : 'Terms of Service — Halal Finder'}
                </h1>
                <p className="text-xs text-slate-500">
                  {isId
                    ? 'Terakhir diperbarui: Desember 2026 • https://halal-finder-rust.vercel.app'
                    : 'Last updated: December 2026 • https://halal-finder-rust.vercel.app'}
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId
                    ? '1. Sifat Informasi Kehalalan'
                    : '1. Reference Nature of Halal Information'}
                </h2>
                <p className="text-xs sm:text-sm">
                  {isId
                    ? 'Informasi restoran, status kehalalan, jam buka, dan lokasi di Halal Finder bersifat referensi berdasarkan data terbuka dan kontribusi komunitas. Pengguna disarankan untuk tetap memverifikasi status kehalalan serta bahan makanan secara langsung di tempat makan sebelum memesan.'
                    : 'Restaurant details, halal statuses, opening hours, and map locations on Halal Finder are provided as a reference based on open data and community contributions. Users are advised to verify halal status and ingredients directly with the restaurant before ordering.'}
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId
                    ? '2. Aturan Konten Komunitas & Moderasi'
                    : '2. Community Content & Moderation'}
                </h2>
                <p className="text-xs sm:text-sm">
                  {isId
                    ? 'Pengguna dilarang mengunggah spam, informasi palsu, tautan berbahaya, atau konten yang melanggar hukum maupun menyinggung pihak lain. Admin berhak meninjau, mengedit, atau menghapus kontribusi dan laporan yang melanggar ketentuan.'
                    : 'Users must not submit spam, false information, malicious links, or illegal/offensive content. Admins reserve the right to review, edit, or remove any submissions or reports that violate these terms.'}
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId
                    ? '3. Aplikasi Gratis & Apresiasi Sukarela'
                    : '3. Free Core App & Voluntary Contributor Tips'}
                </h2>
                <p className="text-xs sm:text-sm">
                  {isId
                    ? 'Seluruh fitur inti Halal Finder dapat digunakan secara gratis. Tautan atau kode QR apresiasi (seperti Ko-fi, PayPal, atau QRIS) bersifat sukarela 100% langsung kepada kontributor dan tidak membuka fitur digital berbayar apa pun di dalam aplikasi.'
                    : 'All core features of Halal Finder are free to use. Contributor tip links or QR codes (such as Ko-fi, PayPal, or QRIS) are 100% voluntary appreciation sent directly to contributors and do not unlock any paid digital features in the app.'}
                </p>
              </section>
            </>
          )}

          {activePage === 'delete-account' && (
            <>
              <div className="border-b border-slate-100 pb-4 space-y-1">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  {isId
                    ? 'Penghapusan Akun — Halal Finder'
                    : 'Account Deletion — Halal Finder'}
                </h1>
                <p className="text-xs text-slate-500">
                  https://halal-finder-rust.vercel.app
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId
                    ? 'Cara Menghapus Akun dari Dalam Aplikasi'
                    : 'How to Delete Your Account Inside the App'}
                </h2>
                <ol className="list-decimal pl-5 space-y-1 text-xs sm:text-sm">
                  <li>
                    {isId
                      ? 'Masuk ke akun Anda di Halal Finder.'
                      : 'Sign in to your account on Halal Finder.'}
                  </li>
                  <li>
                    {isId
                      ? 'Ketuk tombol profil Anda di pojok kanan atas untuk membuka modal Kontribusiku.'
                      : 'Tap your profile button in the top-right header to open My Activity.'}
                  </li>
                  <li>
                    {isId
                      ? 'Buka tab Tip QR, gulir ke bagian Hapus Akun Permanen, lalu ikuti konfirmasi.'
                      : 'Open the Tip QR tab, scroll to Delete Account Permanently, and confirm.'}
                  </li>
                </ol>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  {isId
                    ? 'Tidak Bisa Masuk? Minta Penghapusan via Email'
                    : 'Cannot Sign In? Request Deletion via Email'}
                </h2>
                <p className="text-xs sm:text-sm">
                  {isId
                    ? 'Jika Anda kehilangan akses ke akun, kirim permintaan penghapusan dari alamat email terdaftar ke '
                    : 'If you lost access to your account, send a deletion request from your registered email address to '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=Halal%20Finder%20Account%20Deletion%20Request`}
                    className="text-emerald-700 font-bold underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  {isId
                    ? '. Permintaan akan diproses maksimal dalam 7 hari kerja.'
                    : '. Requests are processed within 7 business days.'}
                </p>
              </section>

              <section className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs sm:text-sm">
                <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {isId
                      ? 'Data yang Dihapus vs Dipertahankan'
                      : 'Data Deleted vs Retained'}
                  </span>
                </h2>
                <p>
                  <strong>{isId ? 'Dihapus permanen:' : 'Permanently deleted:'}</strong>{' '}
                  {isId
                    ? 'Akun Supabase Auth, profil (nama & email), foto avatar, gambar/tautan QR tip, verifikasi pribadi, serta daftar bookmark lokal di perangkat.'
                    : 'Your Supabase Auth account, profile (name & email), avatar photo, tip QR images/links, personal verifications, and local device bookmarks.'}
                </p>
                <p>
                  <strong>{isId ? 'Dipertahankan secara anonim:' : 'Retained anonymously:'}</strong>{' '}
                  {isId
                    ? 'Spot restoran publik yang sudah disetujui dapat tetap tampil tanpa identitas pribadi Anda demi menjaga keakuratan peta komunitas.'
                    : 'Approved public restaurant listings may remain on the map without your personal identity to preserve community map accuracy.'}
                </p>
              </section>

            </>
          )}
        </article>
      </main>
    </div>
  );
}
