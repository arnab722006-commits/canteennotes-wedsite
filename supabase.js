/* Canteen Notes — Supabase connection.
   Paste your own two values below (Supabase dashboard → Project Settings → API). */
(function () {
  var SUPABASE_URL = 'https://canteen-notes-6413ea.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_IKFatbtOKCHyDjK9KYO83w_aeS98kSc';

  var ready = window.supabase && SUPABASE_URL.indexOf('YOUR-PROJECT-ID') === -1 && SUPABASE_ANON_KEY.indexOf('YOUR-ANON') === -1;
  window.sb = ready ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  }) : null;
})();
